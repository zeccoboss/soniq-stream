/** biome-ignore-all assist/source/organizeImports: <> */
import { trackService } from "@zecco/services/api/track.service";
import { libraryService } from "@zecco/services/api/library.service";
import meService from "@zecco/services/api/me.service.js";
import { on } from "@zecco/events/network-events.js";
import { BaseStore } from "./base.store";
import { toCoverUrl } from "@zecco/pages/Library/library.helpers.js";

// Every track entering the player gets a ready-to-use coverUrl,
// so no page has to remember to call toPlayerTrack first.
const withCover = (track) =>
	track && !track.coverUrl
		? { ...track, coverUrl: toCoverUrl(track.cover) || null }
		: track;

/**
 * PlayerStore — audio playback engine with Media Session (SMTC) support
 *
 * Design rules
 * ────────────
 * 1. QUEUE = paper playlist, #queueIndex = finger pointing at a line.
 *    next / prev / playAt ONLY move the finger. They never splice, sort
 *    or replace the array.
 * 2. The queue only changes through: loadTrack, loadQueue, playNext,
 *    addToQueue, toggleShuffle, clear.
 * 3. Nothing outside this class ever receives the internal arrays.
 *    Getters and events hand out copies.
 * 4. Every async load is tagged with a session id. If a newer load
 *    starts, the older one quietly dies and never touches state.
 * 5. Track uuids in a queue are assumed unique (loadQueue dedupes).
 */

const SYNC_DEBOUNCE_MS = 500;
const SYNC_HEARTBEAT_MS = 30_000;
const STREAM_URL_TTL_MS = 5 * 60 * 1000;
const STREAM_CACHE_MAX = 20;
const MAX_CONSECUTIVE_FAILURES = 3;
const CAN_PLAY_TIMEOUT_MS = 10_000;
const HISTORY_MAX = 200;
const PREV_RESTART_THRESHOLD_S = 3;
const STREAM_URL_EXPIRY_BUFFER_MS = 30_000;

// S3 presigned URLs include their signing time and lifetime in the query.
// Feed payloads can sit in memory before playback, so cache age alone is not
// enough to tell whether one is still usable.
const getSignedUrlExpiry = (value) => {
	if (!value) return null;
	try {
		const params = new URL(value).searchParams;
		const getParam = (name) =>
			params.get(name) ?? params.get(name.toLowerCase());
		const signedAt = getParam("X-Amz-Date");
		const expiresIn = Number(getParam("X-Amz-Expires"));
		if (!signedAt || !Number.isFinite(expiresIn)) return null;

		const match = signedAt.match(
			/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,
		);
		if (!match) return null;
		const [, year, month, day, hour, minute, second] = match;
		return (
			Date.UTC(year, month - 1, day, hour, minute, second) + expiresIn * 1000
		);
	} catch {
		return null;
	}
};

const isSignedUrlUsable = (url) => {
	const expiresAt = getSignedUrlExpiry(url);
	return (
		expiresAt === null || expiresAt - Date.now() > STREAM_URL_EXPIRY_BUFFER_MS
	);
};

class PlayerStore extends BaseStore {
	// ── Queue / track ────────────────────────────────────────
	#currentTrack = null;
	#originalQueue = []; // un-shuffled order
	#queue = []; // live order (shuffled when shuffle is on)
	#queueIndex = 0;
	#queueSource = null;

	// ── Playback state ────────────────────────────────────────
	#isShuffle = false;
	#repeatMode = "none"; // "none" | "one" | "all"
	#volume = 1;
	#previousVolume = 1;
	#playState = null;
	#isPlaying = false;
	#isLoading = false;
	#wasPlayingBeforeOffline = false;

	// ── HTML Audio element ────────────────────────────────────
	#audio = new Audio();
	#warmAudio = null;

	// ── Web Audio nodes ───────────────────────────────────────
	#audioCtx = null;
	#sourceNode = null;
	#gainNode = null;
	#analyserNode = null;
	#graphFailed = false;

	// ── Load / abort bookkeeping ──────────────────────────────
	#sessionId = 0;
	#preparingSession = 0; // non-zero while a track is being loaded
	#autoplayIntent = false; // "should it play when ready?"
	#pendingStartAt = 0; // seconds to jump to once loaded
	#recoverAttempts = 0;
	#failures = 0; // consecutive load failures
	#prefetchCache = new Map(); // uuid -> { url, ts }
	#broadcastChannel = null;
	#remotePause = false;

	// ── Smart features ────────────────────────────────────────
	#smartAutoplay = false;
	#playHistory = [];

	// ── Play counting ─────────────────────────────────────────
	#playRecordedFor = null; // uuid already reported to the server

	// ── Sleep timer ───────────────────────────────────────────
	#sleepTimeoutId = null;
	#sleepEndsAt = 0;

	// ── DB sync ───────────────────────────────────────────────
	#syncTimerId = null;
	#queuePersistTimerId = null;
	#heartbeatId = null;
	#restoreStarted = false;

	constructor() {
		super();

		this.#setupAudio();
		this.#setupCrossTabCommunication();
		this.#setupNetworkListeners();
		this.#setupMediaSessionControls();
		this.#setupLifecycleListeners();

		const raw = this.storageGet("volume");
		const saved = raw == null ? NaN : Number(raw);
		this.volume = Number.isFinite(saved) ? saved : 1;
	}

	// ═══════════════════════════════════════════════════════════
	// AUDIO ELEMENT SETUP
	// ═══════════════════════════════════════════════════════════

	#setupAudio() {
		const audio = this.#audio;
		audio.preload = "auto";
		audio.crossOrigin = "anonymous";
		audio.setAttribute("playsinline", "");

		audio.addEventListener("ended", () => {
			this.#playRecordedFor = null; // so "repeat one" counts every loop
			this.markCompleted();
			if (this.#repeatMode === "one") {
				this.seekTo(0);
				this.play();
				return;
			}
			this.nextTrack({ auto: true });
		});

		audio.addEventListener("play", () => {
			this.#isPlaying = true;
			this.emit("player_store:play_state_changed", { isPlaying: true });
			this.#setupMediaSessionControls(); // iOS: handlers must be set after audio starts
			this.#broadcastChannel?.postMessage({ type: "PLAYING" });
			this.#startHeartbeat();
			this.#updatePlaybackState();
			this.#updatePositionState();
			this.#syncPlayState();
		});

		audio.addEventListener("playing", () => {
			this.#failures = 0;
			this.#recoverAttempts = 0;
			this.#setLoading(false);
		});

		audio.addEventListener("pause", () => {
			this.#isPlaying = false;
			this.emit("player_store:play_state_changed", { isPlaying: false });
			this.#stopHeartbeat();
			this.#updatePlaybackState();
			this.#updatePositionState();
			// A pause caused by another tab must not write to the DB,
			// or it can overwrite the other tab's "playing" state.
			if (this.#remotePause) this.#remotePause = false;
			else this.#syncPlayState();
		});

		audio.addEventListener("waiting", () => this.#setLoading(true));

		audio.addEventListener("canplay", () => {
			if (!this.#preparingSession) this.#setLoading(false);
		});

		audio.addEventListener("error", () => this.#handleMediaError());

		audio.addEventListener("timeupdate", () => {
			this.emit("player_store:progress", this.progress);
			this.#maybeRecordPlay();
			this.#updatePositionState();
			// Backup for the sleep timer: setTimeout can be throttled in
			// background tabs, timeupdate keeps firing while audio plays.
			if (this.#sleepEndsAt && Date.now() >= this.#sleepEndsAt) {
				this.#fireSleep();
			}
		});

		audio.addEventListener("loadedmetadata", () =>
			this.#updatePositionState(),
		);
		audio.addEventListener("durationchange", () => {
			if (this.#preparingSession) return; // announced when the track is ready
			this.#updatePositionState();
			this.emit("player_store:duration_changed", this.duration);
		});
	}

	#setLoading(value) {
		if (this.#isLoading === value) return;
		this.#isLoading = value;
		this.emit("player_store:track_loading", value);
	}

	// Counts a play once it has been listened to for a while.
	// Runs on every timeupdate, so the guards at the top keep it cheap.
	#maybeRecordPlay() {
		const track = this.#currentTrack;
		if (
			!track ||
			this.#playRecordedFor === track.uuid ||
			!this.#isAuthenticated()
		) {
			return;
		}

		// 30 seconds, or halfway for very short tracks
		const threshold = Math.min(30, (this.duration || 60) / 2);
		if (this.progress < threshold) return;

		this.#playRecordedFor = track.uuid;
		libraryService.recordPlay(track.uuid).catch(() => {}); // non-critical
	}

	// An expired signed stream URL or a dropped connection ends up here.
	// Try ONE silent reload from the same position before giving up.
	#handleMediaError() {
		const err = this.#audio.error;
		console.warn("[PlayerStore] Audio element error:", err);

		if (
			!this.#currentTrack ||
			this.#preparingSession ||
			!this.#audio.getAttribute("src")
		) {
			return;
		}

		const wasPlaying = !this.#audio.paused || this.#isPlaying;

		if (navigator.onLine === false) {
			this.#wasPlayingBeforeOffline = wasPlaying;
			return;
		}

		if (this.#recoverAttempts >= 1) return;
		this.#recoverAttempts++;
		this.#reloadCurrent(wasPlaying);
	}

	async #reloadCurrent(shouldPlay) {
		const track = this.#currentTrack;
		if (!track) return;
		const position = this.progress;
		this.#prefetchCache.delete(track.uuid);
		await this.prepare(track, false, shouldPlay, position);
	}

	// ═══════════════════════════════════════════════════════════
	// WEB AUDIO CONTEXT
	// ═══════════════════════════════════════════════════════════

	ensureAudioContext() {
		if (!this.#audioCtx && !this.#graphFailed) {
			let ctx = null;
			try {
				const AudioContextClass =
					window.AudioContext || window.webkitAudioContext;
				ctx = new AudioContextClass();

				const source = ctx.createMediaElementSource(this.#audio);
				const gain = ctx.createGain();
				const analyser = ctx.createAnalyser();

				source.connect(analyser);
				analyser.connect(gain);
				gain.connect(ctx.destination);

				this.#audioCtx = ctx;
				this.#sourceNode = source;
				this.#gainNode = gain;
				this.#analyserNode = analyser;

				// Once the graph owns the sound, volume lives on the gain
				// node only. If both the element and the gain are turned
				// down, volume gets applied twice (0.5 becomes 0.25), and
				// iOS ignores audio.volume anyway.
				this.#gainNode.gain.value = this.#volume;
				this.#audio.volume = 1;
			} catch (err) {
				// The element then plays natively, just without analyser/gain.
				console.warn("[PlayerStore] Web Audio setup failed:", err);
				this.#graphFailed = true;
				ctx?.close?.().catch(() => {});
			}
		}

		// Browsers suspend the context (hidden tab, iOS interruptions).
		// Never await this: on iOS the promise can stay pending until a
		// gesture, and awaiting it would freeze play().
		if (this.#audioCtx && this.#audioCtx.state !== "running") {
			this.#audioCtx.resume().catch(() => {});
		}
	}

	#applyVolume() {
		if (this.#gainNode && this.#audioCtx) {
			this.#audio.volume = 1;
			// short ramp instead of a hard jump, avoids clicks
			this.#gainNode.gain.setTargetAtTime(
				this.#volume,
				this.#audioCtx.currentTime,
				0.015,
			);
		} else {
			this.#audio.volume = this.#volume;
		}
	}

	// ═══════════════════════════════════════════════════════════
	// SYSTEM INTEGRATIONS
	// ═══════════════════════════════════════════════════════════

	#setupCrossTabCommunication() {
		if (!("BroadcastChannel" in window)) return;

		this.#broadcastChannel = new BroadcastChannel("soniqstream_player");
		this.#broadcastChannel.onmessage = (event) => {
			if (event.data?.type === "PLAYING" && this.#isPlaying) {
				this.#remotePause = true;
				this.#wasPlayingBeforeOffline = false;
				this.#audio.pause();
			}
		};
	}

	#setupNetworkListeners() {
		// Going offline does NOT pause anymore: the browser keeps playing
		// whatever is buffered. We only remember the intent, and if the
		// stream actually stalled, we reload it from the same spot when
		// the network is back.
		on("NETWORK_OFFLINE", () => {
			this.#wasPlayingBeforeOffline =
				this.#isPlaying ||
				(!!this.#preparingSession && this.#autoplayIntent);
		});

		on("NETWORK_ONLINE", () => {
			if (!this.#wasPlayingBeforeOffline) return;
			this.#wasPlayingBeforeOffline = false;
			if (!this.#currentTrack) return;

			const a = this.#audio;
			const needsReload =
				!a.getAttribute("src") ||
				!!a.error ||
				a.readyState < HTMLMediaElement.HAVE_FUTURE_DATA;

			if (needsReload && !this.#preparingSession) this.#reloadCurrent(true);
			else this.play();
		});
	}

	#setupLifecycleListeners() {
		document.addEventListener("visibilitychange", () => {
			if (document.visibilityState === "visible") {
				// Tab is back: wake the Web Audio graph if the browser
				// suspended it, otherwise <audio> plays but nothing is heard.
				if (this.#isPlaying) this.ensureAudioContext();
				this.#updatePositionState();
			} else {
				// Tab hidden: do NOT pause. Just make sure the latest
				// position is saved, since mobile browsers may kill the
				// page without a clean unload.
				this.#flushSync();
			}
		});

		// pagehide is the reliable "leaving" event (beforeunload is
		// skipped on mobile).
		window.addEventListener("pagehide", () => this.#handleUnload());
	}

	// ── Media Session (SMTC) ──────────────────────────────────

	#setupMediaSessionControls() {
		if (!("mediaSession" in navigator)) return;

		// ensureAudioContext can throw when the screen is locked; never let it
		// stop the actual skip.
		const wake = () => {
			try {
				this.ensureAudioContext();
			} catch {
				/* ignore */
			}
		};

		const handlers = {
			play: () => {
				wake();
				this.play();
			},
			pause: () => this.pause(),
			previoustrack: () => {
				wake();
				this.prevTrack();
			},
			nexttrack: () => {
				wake();
				this.nextTrack();
			},
			seekto: (details) => {
				if (details.seekTime != null) this.seekTo(details.seekTime);
			},
			// On iOS, registering seek handlers REPLACES the prev/next buttons with
			// +/-10s buttons, so make sure they stay unset.
			seekbackward: null,
			seekforward: null,
		};

		for (const [action, handler] of Object.entries(handlers)) {
			try {
				navigator.mediaSession.setActionHandler(action, handler);
			} catch {
				/* action not supported on this browser */
			}
		}

		this.#updatePlaybackState();
	}

	#updatePlaybackState() {
		if (!("mediaSession" in navigator)) return;
		navigator.mediaSession.playbackState = !this.#currentTrack
			? "none"
			: this.#isPlaying
				? "playing"
				: "paused";
	}

	#updatePositionState() {
		if (!("mediaSession" in navigator)) return;
		if (!navigator.mediaSession.setPositionState) return;

		const duration = this.duration;
		// setPositionState throws on NaN / 0 / Infinity durations
		if (!Number.isFinite(duration) || duration <= 0) return;

		try {
			navigator.mediaSession.setPositionState({
				duration,
				playbackRate: this.#audio.playbackRate || 1,
				position: Math.min(Math.max(0, this.progress), duration),
			});
		} catch {
			/* ignore bad state */
		}
	}

	#updateMediaSessionMetadata(track) {
		if (!("mediaSession" in navigator)) return;

		if (!track) {
			navigator.mediaSession.metadata = null;
			return;
		}

		const cover = track.coverUrl ?? track.cover;

		navigator.mediaSession.metadata = new MediaMetadata({
			title: track.title || "Unknown Title",
			artist: track.artist || "Unknown Artist",
			artwork: cover
				? [
						{ src: cover, sizes: "96x96" },
						{ src: cover, sizes: "256x256" },
						{ src: cover, sizes: "512x512" },
					]
				: [],
		});
	}

	// ═══════════════════════════════════════════════════════════
	// GETTERS / SETTERS
	// ═══════════════════════════════════════════════════════════

	get currentTrack() {
		return this.#currentTrack;
	}
	// Copy: the UI can sort/splice it all day without touching the store.
	get queue() {
		return [...this.#queue];
	}
	get queueSource() {
		return this.#queueSource?.label || "Your queue";
	}
	get isPlaying() {
		return this.#isPlaying;
	}
	get isShuffle() {
		return this.#isShuffle;
	}
	get repeatMode() {
		return this.#repeatMode;
	}
	get volume() {
		return this.#volume;
	}
	get analyserNode() {
		return this.#analyserNode;
	}
	get isLoading() {
		return this.#isLoading;
	}
	get playState() {
		return this.#playState ? { ...this.#playState } : null;
	}
	get queueIndex() {
		return this.#queueIndex;
	}
	get progress() {
		// while a track is loading the element still holds the previous one
		return this.#preparingSession
			? this.#pendingStartAt
			: this.#audio.currentTime || 0;
	}
	get duration() {
		if (this.#preparingSession) return 0;
		const d = this.#audio.duration;
		return Number.isFinite(d) ? d : 0;
	}
	get sleepTimeRemaining() {
		return this.#sleepEndsAt
			? Math.max(0, this.#sleepEndsAt - Date.now())
			: 0;
	}

	set volume(value) {
		if (typeof value !== "number" || Number.isNaN(value)) return;
		this.#volume = Math.min(1, Math.max(0, value));
		this.#applyVolume();
		this.storageSet("volume", this.#volume);
		this.emit("player_store:volume_changed", this.#volume);
	}

	toggleMute() {
		if (this.volume > 0) {
			this.#previousVolume = this.volume;
			this.volume = 0;
		} else {
			this.volume = this.#previousVolume > 0 ? this.#previousVolume : 1;
		}
	}

	// ═══════════════════════════════════════════════════════════
	// AUTH & SYNC
	// ═══════════════════════════════════════════════════════════

	#isAuthenticated() {
		return !!this.storageGet("token");
	}

	async restoreSavedState() {
		if (this.#restoreStarted || this.#currentTrack) return;
		this.#restoreStarted = true;
		try {
			let state = null;
			if (this.#isAuthenticated()) {
				try {
					const response = await meService.getPlayerState();
					state = response?.data ?? response;
				} catch (error) {
					console.warn(
						"[PlayerStore] Could not restore server play state:",
						error?.message,
					);
				}
			}

			let track = state?.currentTrack;
			let progressMs = state?.progressMs ?? 0;
			if (!track?.uuid) {
				const local = this.storageGet("play_state");
				if (local?.trackUuid) {
					const response = await trackService.getTrackByUuid(
						local.trackUuid,
					);
					track = response?.data?.data ?? response?.data ?? null;
					progressMs = local.progressMs ?? 0;
				}
			}
			if (!track?.uuid) return;
			// The user's choice wins over restore.
			if (this.#currentTrack) return;

			try {
				const savedQueue = this.storageGet("play_queue");
				if (
					savedQueue?.v === 1 &&
					Array.isArray(savedQueue.queue) &&
					savedQueue.queue.length <= 300 &&
					savedQueue.queue.some(
						(savedTrack) => savedTrack?.uuid === track.uuid,
					)
				) {
					this.#queue = savedQueue.queue.filter(
						(savedTrack) => savedTrack?.uuid,
					);
					const original = Array.isArray(savedQueue.original)
						? savedQueue.original.map((uuid) =>
								this.#queue.find(
									(savedTrack) => savedTrack.uuid === uuid,
								),
							)
						: [];
					this.#originalQueue =
						Array.isArray(savedQueue.original) && original.every(Boolean)
							? original
							: [...this.#queue];
					this.#queueIndex = this.#queue.findIndex(
						(savedTrack) => savedTrack.uuid === track.uuid,
					);
					this.#queueSource = savedQueue.source
						? { label: savedQueue.source }
						: null;
					this.#isShuffle = !!savedQueue.shuffle;
					if (["none", "one", "all"].includes(savedQueue.repeat)) {
						this.#repeatMode = savedQueue.repeat;
					}
					this.#emitQueueChanged();
				}
			} catch (error) {
				console.warn(
					"[PlayerStore] Could not restore saved queue:",
					error?.message,
				);
			}

			const coverUrl = toCoverUrl(track.cover);

			await this.prepare(
				{
					...track,
					cover: coverUrl || null,
					coverUrl: coverUrl || null,
				},
				false,
				false,
				Math.max(0, progressMs) / 1000,
			);
		} finally {
			this.#restoreStarted = false;
		}
	}

	#currentProgressMs() {
		// While a track is loading, audio.currentTime still belongs to the
		// PREVIOUS track, so never report it for the new one.
		return this.#preparingSession
			? Math.round(this.#pendingStartAt * 1000)
			: Math.round(this.progress * 1000);
	}

	#snapshot() {
		return {
			trackUuid: this.#currentTrack?.uuid || null,
			progressMs: this.#currentProgressMs(),
			isPlaying: this.#isPlaying,
		};
	}

	// Local copy is instant. The DB call is a trailing debounce: bursts
	// (rapid skipping, seek + pause) collapse into ONE request that sends
	// the final state. The old version dropped everything within 500ms,
	// so the last state change could be lost.
	#syncPlayState() {
		this.#playState = this.#snapshot();
		this.storageSet("play_state", this.#playState);

		if (!this.#isAuthenticated()) return;

		if (this.#syncTimerId) clearTimeout(this.#syncTimerId);
		this.#syncTimerId = setTimeout(() => this.#flushSync(), SYNC_DEBOUNCE_MS);
	}

	async #flushSync() {
		if (this.#syncTimerId) {
			clearTimeout(this.#syncTimerId);
			this.#syncTimerId = null;
		}
		if (!this.#isAuthenticated()) return;

		try {
			await trackService.syncPlayerStateWithDatabase(this.#snapshot());
		} catch (err) {
			console.warn("[PlayerStore] Sync failed:", err?.message);
		}
	}

	#startHeartbeat() {
		if (this.#heartbeatId) return;
		this.#heartbeatId = setInterval(
			() => this.#syncPlayState(),
			SYNC_HEARTBEAT_MS,
		);
	}

	#stopHeartbeat() {
		if (!this.#heartbeatId) return;
		clearInterval(this.#heartbeatId);
		this.#heartbeatId = null;
	}

	#handleUnload() {
		this.#persistQueue(true);
		const state = { ...this.#snapshot(), isPlaying: false };
		this.storageSet("play_state", state);

		if (
			this.#isAuthenticated() &&
			state.trackUuid &&
			(this.#isPlaying || this.#syncTimerId)
		) {
			meService.savePlayerStateOnExit(state).catch(() => {});
		}
	}

	// ═══════════════════════════════════════════════════════════
	// QUEUE HELPERS (the only code allowed to reorder arrays)
	// ═══════════════════════════════════════════════════════════

	#emitQueueChanged() {
		this.emit("player_store:queue_changed", {
			queue: [...this.#queue], // copy, listeners can't mutate us
			queueIndex: this.#queueIndex,
			isShuffle: this.#isShuffle,
			queueSource: this.queueSource,
		});
		this.#persistQueue();
	}

	#persistQueue(immediate = false) {
		if (this.#queuePersistTimerId) {
			clearTimeout(this.#queuePersistTimerId);
			this.#queuePersistTimerId = null;
		}
		const save = () => {
			this.#queuePersistTimerId = null;
			try {
				if (!this.#queue.length) {
					this.storageRemove("play_queue");
					return;
				}
				const max = 300;
				const start = Math.max(
					0,
					Math.min(
						this.#queueIndex - Math.floor(max / 2),
						this.#queue.length - max,
					),
				);
				const queue = this.#queue.slice(start, start + max).map((track) => {
					const slim = { ...track };
					delete slim.media;
					delete slim.storage;
					return slim;
				});
				this.storageSet("play_queue", {
					v: 1,
					queue,
					original: this.#originalQueue.map((track) => track.uuid),
					index: this.#queueIndex - start,
					source: this.#queueSource?.label ?? null,
					shuffle: this.#isShuffle,
					repeat: this.#repeatMode,
				});
			} catch (error) {
				console.warn("[PlayerStore] Could not save queue:", error?.message);
			}
		};
		if (immediate) {
			save();
			return;
		}
		this.#queuePersistTimerId = setTimeout(save, SYNC_DEBOUNCE_MS);
	}

	#removeByUuid(list, uuid) {
		const i = list.findIndex((t) => t.uuid === uuid);
		if (i !== -1) list.splice(i, 1);
		return i;
	}

	// Put `track` directly after the playing song, in both queues.
	// Works whether the track is new or already somewhere in the queue.
	#insertAfterCurrent(track) {
		const curUuid = this.#currentTrack.uuid;

		// live queue
		const removedAt = this.#removeByUuid(this.#queue, track.uuid);
		if (removedAt !== -1 && removedAt < this.#queueIndex) {
			this.#queueIndex--; // finger stays on the same song
		}
		this.#queue.splice(this.#queueIndex + 1, 0, track);

		// un-shuffled queue, so turning shuffle off doesn't lose/misplace it
		this.#removeByUuid(this.#originalQueue, track.uuid);
		const oCur = this.#originalQueue.findIndex((t) => t.uuid === curUuid);
		this.#originalQueue.splice(
			oCur === -1 ? this.#originalQueue.length : oCur + 1,
			0,
			track,
		);
	}

	#shuffleWithPivot(list, pivotUuid) {
		const pivot = pivotUuid ? list.find((t) => t.uuid === pivotUuid) : null;
		const rest = list.filter((t) => t !== pivot);
		for (let i = rest.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[rest[i], rest[j]] = [rest[j], rest[i]];
		}
		return pivot ? [pivot, ...rest] : rest;
	}

	// Replace the whole queue (load* only). Respects the shuffle toggle so
	// the flag never lies about the actual order.
	#setQueue(tracks, startIndex) {
		const valid = tracks.filter((t) => t?.uuid);
		const unique = [...new Map(valid.map((t) => [t.uuid, t])).values()];
		const startUuid = tracks[startIndex]?.uuid;
		let start = unique.findIndex((t) => t.uuid === startUuid);
		if (start === -1) start = 0;

		this.#originalQueue = [...unique];

		if (this.#isShuffle) {
			this.#queue = this.#shuffleWithPivot(unique, unique[start]?.uuid);
			this.#queueIndex = 0;
		} else {
			this.#queue = [...unique];
			this.#queueIndex = start;
		}
	}

	/** @returns {"started"|"next"|"current"} */
	playNext(track) {
		if (!track?.uuid) return "current";

		if (!this.#currentTrack) {
			this.ensureAudioContext();
			this.loadTrack(track);
			return "started";
		}
		if (track.uuid === this.#currentTrack.uuid) return "current";

		this.#insertAfterCurrent(track);
		this.#emitQueueChanged();
		return "next";
	}

	/** @returns {"started"|"added"|"moved"|"current"} */
	addToQueue(track) {
		track = withCover(track);
		if (!track?.uuid) return "current";

		if (!this.#currentTrack) {
			this.ensureAudioContext();
			this.loadTrack(track);
			return "started";
		}
		if (track.uuid === this.#currentTrack.uuid) return "current";

		// Already queued (ahead OR already played) -> bring it up next
		if (this.#queue.some((t) => t.uuid === track.uuid)) {
			this.#insertAfterCurrent(track);
			this.#emitQueueChanged();
			return "moved";
		}

		this.#queue.push(track);
		this.#originalQueue.push(track);
		this.#emitQueueChanged();
		return "added";
	}

	// ═══════════════════════════════════════════════════════════
	// QUEUE & LOAD
	// ═══════════════════════════════════════════════════════════

	async loadTrack(track) {
		track = withCover(track);
		if (!track?.uuid) return;
		this.#setQueue([track], 0);
		this.#emitQueueChanged();
		await this.prepare(track, false, true);
	}

	async loadQueue(tracks = [], startIndex = 0, source = null) {
		if (!tracks.length) return;
		tracks = tracks.map(withCover);
		const idx = Math.min(Math.max(0, startIndex | 0), tracks.length - 1);
		this.#queueSource = source ? { label: source } : null;
		this.#setQueue(tracks, idx);
		if (!this.#queue.length) return;
		this.#emitQueueChanged();
		await this.prepare(this.#queue[this.#queueIndex], false, true);
	}

	// Pointer move only
	async playAt(index) {
		if (index < 0 || index >= this.#queue.length) return;
		this.#queueIndex = index;
		await this.prepare(this.#queue[index], false, true);
	}

	async playByUuid(uuid) {
		const index = this.#queue.findIndex((t) => t.uuid === uuid);
		if (index !== -1) await this.playAt(index);
	}

	// ═══════════════════════════════════════════════════════════
	// PREPARE & STREAM
	// ═══════════════════════════════════════════════════════════

	#getCachedUrl(uuid) {
		const entry = this.#prefetchCache.get(uuid);
		if (!entry) return null;
		if (
			Date.now() - entry.ts > STREAM_URL_TTL_MS ||
			!isSignedUrlUsable(entry.url)
		) {
			this.#prefetchCache.delete(uuid);
			return null;
		}
		return entry.url;
	}

	#getTrackStreamUrl(track) {
		const stream = track?.media?.stream;
		const url = typeof stream === "string" ? stream : stream?.url;
		return typeof url === "string" && isSignedUrlUsable(url) ? url : null;
	}

	#cacheUrl(uuid, url) {
		this.#prefetchCache.set(uuid, { url, ts: Date.now() });
		while (this.#prefetchCache.size > STREAM_CACHE_MAX) {
			this.#prefetchCache.delete(this.#prefetchCache.keys().next().value);
		}
	}

	#clearWarmAudio() {
		try {
			if (!this.#warmAudio) return;
			this.#warmAudio.removeAttribute("src");
			this.#warmAudio.load();
		} catch {
			/* non-critical */
		}
	}

	#warmTrackUrl(track, url) {
		try {
			if (navigator.connection?.saveData) return;
			if (this.#queue[this.#queueIndex + 1]?.uuid !== track.uuid) return;
			if (!this.#warmAudio) this.#warmAudio = new Audio();
			if (this.#warmAudio.getAttribute("src") === url) return;
			this.#warmAudio.preload = "metadata";
			this.#warmAudio.src = url;
		} catch {
			/* non-critical */
		}
	}

	async #prefetchNext() {
		try {
			const next = this.#queue[this.#queueIndex + 1];
			if (!next) {
				this.#clearWarmAudio();
				return;
			}

			let url = this.#getCachedUrl(next.uuid);
			if (!url) {
				url = this.#getTrackStreamUrl(next);
				if (url) this.#cacheUrl(next.uuid, url);
			}
			if (!url) {
				const res = await trackService.streamTrack(next.uuid);
				url = res.data.streamUrl;
				this.#cacheUrl(next.uuid, url);
			}
			this.#warmTrackUrl(next, url);
		} catch {
			/* non-critical */
		}
	}

	async prepare(track, isRetry = false, shouldPlay = false, startAt = 0) {
		if (!track?.uuid) return;

		const session = ++this.#sessionId;
		this.#preparingSession = session;
		this.#autoplayIntent = shouldPlay;
		this.#pendingStartAt = Math.max(0, startAt) || 0;
		this.#setLoading(true);

		if (!this.#audio.paused) this.#audio.pause();

		// Only announce when the track actually changed (a reload of the
		// same track after a network hiccup shouldn't make the UI flash).
		if (this.#currentTrack?.uuid !== track.uuid) {
			this.#currentTrack = track;
			this.#playRecordedFor = null;
			this.#recoverAttempts = 0;
			this.emit("player_store:track_changed", track);
			this.#updateMediaSessionMetadata(track);
			this.#setupMediaSessionControls(); // iOS: handlers must be set after metadata is set
			this.#updatePlaybackState();
		}
		this.#syncPlayState();

		try {
			let url = isRetry ? null : this.#getCachedUrl(track.uuid);
			if (!url && !isRetry) url = this.#getTrackStreamUrl(track);
			if (!url) {
				const res = await trackService.streamTrack(track.uuid);
				url = res.data.streamUrl;
			}
			this.#cacheUrl(track.uuid, url);

			if (session !== this.#sessionId) return;

			this.#audio.src = url;
			this.#audio.load();

			await this.#waitForCanPlay(session);
			if (session !== this.#sessionId) return;

			if (this.#pendingStartAt > 0) {
				this.#audio.currentTime = this.#pendingStartAt;
			}
			this.#pendingStartAt = 0;
			this.#preparingSession = 0;

			this.#updatePositionState();
			this.emit("player_store:duration_changed", this.duration);

			// Read the intent NOW: the user may have hit play/pause while
			// the track was loading.
			if (this.#autoplayIntent) {
				await this.#startPlayback();
				if (!this.#audio.paused) {
					this.emit("player_store:player_status_changed", true);
				}
			}
			if (this.#audio.paused) this.#setLoading(false);

			this.#prefetchNext();
		} catch (err) {
			// A newer load took over. Say nothing, touch nothing.
			// (Before, this path flipped isLoading to false while the
			// newer track was still loading.)
			if (session !== this.#sessionId) return;

			if (!isRetry) {
				// One retry with a fresh stream URL (covers expired URLs)
				this.#prefetchCache.delete(track.uuid);
				return this.prepare(
					track,
					true,
					this.#autoplayIntent,
					this.#pendingStartAt,
				);
			}

			console.error("[PlayerStore] prepare failed permanently:", err);
			this.#preparingSession = 0;
			this.#pendingStartAt = 0;
			this.#setLoading(false);
			this.#handleTrackFailure(track);
		} finally {
			if (this.#preparingSession === session) this.#preparingSession = 0;
		}
	}

	#handleTrackFailure(track) {
		const offline = navigator.onLine === false;
		this.emit("player_store:playback_error", { track, offline });

		// Offline: skipping through the queue is pointless, every track
		// would fail. Wait for NETWORK_ONLINE to recover.
		if (offline) {
			this.#wasPlayingBeforeOffline = this.#autoplayIntent;
			return;
		}

		// Stop the "skip, fail, skip, fail" loop through a bad queue.
		this.#failures++;
		if (this.#failures >= MAX_CONSECUTIVE_FAILURES) {
			this.#failures = 0;
			return;
		}

		if (this.#queue.length > 1) this.nextTrack({ auto: true });
	}

	#waitForCanPlay(session) {
		if (this.#audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
			return Promise.resolve();
		}

		return new Promise((resolve, reject) => {
			const cleanup = () => {
				this.#audio.removeEventListener("canplay", onReady);
				this.#audio.removeEventListener("error", onError);
				clearTimeout(timer);
			};

			const onReady = () => {
				cleanup();
				if (session !== this.#sessionId) reject(new Error("Superseded"));
				else resolve();
			};

			const onError = () => {
				cleanup();
				reject(this.#audio.error ?? new Error("Audio element error"));
			};

			const timer = setTimeout(() => {
				cleanup();
				resolve();
			}, CAN_PLAY_TIMEOUT_MS);

			this.#audio.addEventListener("canplay", onReady, { once: true });
			this.#audio.addEventListener("error", onError, { once: true });
		});
	}

	// ═══════════════════════════════════════════════════════════
	// PLAYBACK CONTROLS
	// ═══════════════════════════════════════════════════════════

	async play() {
		if (!this.#currentTrack) return;

		// Track still loading: don't play the OLD audio that's still in
		// the element. Just record "play when ready".
		if (this.#preparingSession) {
			this.#autoplayIntent = true;
			return;
		}

		await this.#startPlayback();
	}

	async #startPlayback() {
		if (!this.#audio.getAttribute("src")) return;

		this.ensureAudioContext(); // builds/resumes, never blocks

		try {
			const p = this.#audio.play();
			if (p) await p;
		} catch (err) {
			// AbortError = a newer load/pause interrupted us. That's normal
			// when skipping quickly, not a "blocked" situation.
			if (err?.name === "AbortError") return;
			console.warn("[PlayerStore] play() blocked:", err?.name, err?.message);
			this.emit("player_store:play_blocked", err);
		}
	}

	pause() {
		this.#wasPlayingBeforeOffline = false; // user intent wins over auto-resume
		if (this.#preparingSession) this.#autoplayIntent = false; // cancel play-when-ready
		this.#audio.pause();
		this.#syncPlayState();
	}

	togglePlay() {
		const active = this.#preparingSession
			? this.#autoplayIntent
			: this.#isPlaying;
		if (active) this.pause();
		else this.play();
	}

	seekTo(seconds) {
		// Loading: the element still holds the previous track, so just
		// remember where to start the new one.
		if (this.#preparingSession) {
			this.#pendingStartAt = Math.max(0, Number(seconds) || 0);
			return;
		}
		const duration = this.duration;
		if (!duration) return;
		this.#audio.currentTime = Math.min(Math.max(0, seconds), duration);
		this.emit("player_store:seeked", this.progress);
		this.#updatePositionState();
		this.#syncPlayState();
	}

	// ═══════════════════════════════════════════════════════════
	// NEXT / PREV (pointer moves only, the queue is never touched)
	// ═══════════════════════════════════════════════════════════

	async nextTrack({ auto = false } = {}) {
		if (!this.#queue.length) return;

		// A skip is only a skip when the user caused it
		if (!auto) this.markSkipped();

		let next = this.#queueIndex + 1;
		if (next >= this.#queue.length) {
			if (this.#repeatMode === "all") {
				next = 0;
			} else {
				// End of queue: stop and rewind
				this.#clearWarmAudio();
				this.pause();
				this.seekTo(0);
				return;
			}
		}

		this.#queueIndex = next;
		await this.prepare(this.#queue[next], false, true);
	}

	async prevTrack() {
		if (!this.#queue.length) return;

		// Restart the current song first (standard player behaviour)
		if (!this.#preparingSession && this.progress > PREV_RESTART_THRESHOLD_S) {
			return this.seekTo(0);
		}

		let prev = this.#queueIndex - 1;
		if (prev < 0) {
			if (this.#repeatMode === "all") {
				prev = this.#queue.length - 1;
			} else {
				return this.seekTo(0); // already at the first track
			}
		}

		this.markSkipped();
		this.#queueIndex = prev;
		await this.prepare(this.#queue[prev], false, true);
	}

	// ═══════════════════════════════════════════════════════════
	// SHUFFLE / REPEAT
	// ═══════════════════════════════════════════════════════════

	toggleShuffle() {
		this.#isShuffle = !this.#isShuffle;
		const curUuid = this.#currentTrack?.uuid;

		if (this.#isShuffle) {
			// current song stays first, everything else gets shuffled
			this.#queue = this.#shuffleWithPivot(this.#originalQueue, curUuid);
			this.#queueIndex = 0;
		} else {
			this.#queue = [...this.#originalQueue];
			this.#queueIndex = Math.max(
				0,
				this.#queue.findIndex((t) => t.uuid === curUuid),
			);
		}

		this.#emitQueueChanged();
	}

	toggleRepeat() {
		const modes = ["none", "one", "all"];
		const next = (modes.indexOf(this.#repeatMode) + 1) % modes.length;
		this.#repeatMode = modes[next];
		this.emit("player_store:repeat_changed", this.#repeatMode);
		this.#emitQueueChanged();
	}

	// ═══════════════════════════════════════════════════════════
	// PLAY HISTORY / SMART AUTOPLAY
	// ═══════════════════════════════════════════════════════════
	// History is recorded, but nothing reads it for ordering yet.
	// The old #predictNext always ended up playing the next track
	// anyway, so it was removed instead of pretending to do something.

	enableSmartAutoplay(state = true) {
		this.#smartAutoplay = state;
	}

	#recordHistory(entry) {
		this.#playHistory.push({ ...entry, ts: Date.now() });
		if (this.#playHistory.length > HISTORY_MAX) {
			this.#playHistory.splice(0, this.#playHistory.length - HISTORY_MAX);
		}
	}

	markCompleted() {
		if (!this.#currentTrack) return;
		this.#recordHistory({ uuid: this.#currentTrack.uuid, completed: true });
	}

	markSkipped() {
		if (!this.#currentTrack) return;
		this.#recordHistory({ uuid: this.#currentTrack.uuid, skipped: true });
	}

	// ═══════════════════════════════════════════════════════════
	// SLEEP TIMER
	// ═══════════════════════════════════════════════════════════

	setSleep(ms) {
		if (!Number.isFinite(ms) || ms <= 0) return;
		if (this.#sleepTimeoutId) clearTimeout(this.#sleepTimeoutId);

		this.#sleepEndsAt = Date.now() + ms;
		this.#sleepTimeoutId = setTimeout(() => this.#fireSleep(), ms);
		this.emit("player_store:sleep_started", ms);
	}

	#fireSleep() {
		if (this.#sleepTimeoutId) clearTimeout(this.#sleepTimeoutId);
		this.#sleepTimeoutId = null;
		this.#sleepEndsAt = 0;
		this.pause();
		this.emit("player_store:sleep_ended");
	}

	clearSleep() {
		if (this.#sleepTimeoutId) clearTimeout(this.#sleepTimeoutId);
		this.#sleepTimeoutId = null;
		this.#sleepEndsAt = 0;
		this.emit("player_store:sleep_cleared");
	}

	// ═══════════════════════════════════════════════════════════
	// CLEAR
	// ═══════════════════════════════════════════════════════════

	clear() {
		// Kill any in-flight load first so it can't resurrect state
		this.#sessionId++;
		this.#preparingSession = 0;
		this.#autoplayIntent = false;
		this.#pendingStartAt = 0;
		this.#failures = 0;
		this.#recoverAttempts = 0;
		this.#playRecordedFor = null;
		this.#clearWarmAudio();

		this.pause();
		// removeAttribute, not src = "": an empty src makes the browser
		// resolve it to the page URL and fire a bogus error.
		this.#audio.removeAttribute("src");
		this.#audio.load();

		this.#currentTrack = null;
		try {
			this.storageRemove("play_queue");
		} catch {}
		this.#queue = [];
		this.#originalQueue = [];
		this.#queueIndex = 0;
		this.#queueSource = null;

		this.#setLoading(false); // was left stuck on true if clear() hit mid-load
		this.#updateMediaSessionMetadata(null);
		this.#updatePlaybackState();

		this.emit("player_store:track_changed", null);
		this.emit("player_store:player_status_changed", false);
		this.#emitQueueChanged();
		this.#syncPlayState();
	}
}

export { PlayerStore };
