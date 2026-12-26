import { store } from "@zecco/store";
import CreateElement from "@zecco/utils/dom/create-element.js";
import TRACK_COVER from "@zecco/assets/images/track-cover.png";
import { createMarquee } from "@zecco/pages/Player/marquee.js";
import { trackService } from "@zecco/services/api/track.service.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import { showOptionsMenu } from "@zecco/components/OptionsMenu/OptionsMenu";
import showPlaylistModal from "@zecco/components/PlaylistModal/PlaylistModal.js";
import { playlistService } from "@zecco/services/api/playlist.service.js";
import { viewNavigate } from "@zecco/utils/view-navigate.js";
import { openSleepTimerMenu } from "@zecco/utils/sleep-timer.helper.js";
import { requireAuth } from "@zecco/utils/require-auth.js";
import { buildShareUrl } from "@zecco/utils/share-url.js";

const formatTime = (seconds) => {
	if (!seconds || Number.isNaN(seconds) || seconds < 0) return "0:00";
	const mins = Math.floor(seconds / 60);
	const secs = Math.floor(seconds % 60);
	return `${mins}:${secs.toString().padStart(2, "0")}`;
};

const SPINNER = `
	<svg class="player-spinner" width="16" height="16" viewBox="0 0 24 24" fill="none"
		style="animation: spin 1s linear infinite;">
		<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2.5"
			stroke-dasharray="45" stroke-linecap="round"/>
	</svg>`;

const clamp01 = (n) => Math.min(1, Math.max(0, n));

const setText = (el, text) => {
	if (el && el.textContent !== text) el.textContent = text;
};

const FooterDesktop = () => {
	const footerInstance = new CreateElement("footer", "Footer");
	footerInstance.addClass("player").setId("footer");

	footerInstance.innerHTML = `
      <div class="player-track">
         <div class="player-thumb">
            <figure class="player-thumb-container">
               <img src="${TRACK_COVER}" alt="Track cover" class="player-thumb-image" id="f-thumb" loading="lazy" width="100" height="100"/>
            </figure>
         </div>
         <div>
            <div class="player-title" id="f-title">No track selected</div>
            <div class="player-artist" id="f-artist">Unknown artist</div>
         </div>
      </div>

      <div class="player-center">
         <div class="ctrl-btns">
            <button class="ctrl" id="btn-shuffle"><i class="bi bi-shuffle"></i></button>
            <button class="ctrl" id="btn-prev"><i class="bi bi-skip-start-fill"></i></button>
            <button class="ctrl main" id="btn-play"><i class="bi bi-play-fill"></i></button>
            <button class="ctrl" id="btn-next"><i class="bi bi-skip-end-fill"></i></button>
            <button class="ctrl" id="btn-loop"><i class="bi bi-repeat"></i></button>
         </div>
         <div class="progress">
            <span class="time" id="f-current-time">0:00</span>
            <div class="track" id="f-track-container">
               <div class="track-fill" id="f-progress-fill"></div>
            </div>
            <span class="time" id="f-total-time" style="text-align: right">0:00</span>
         </div>
      </div>

      <div class="player-right">
         <div class="vol">
            <span class="vol-icon" id="f-vol-icon"><i class="bi bi-volume-up-fill"></i></span>
            <div class="vol-track" id="f-vol-track"><div class="vol-fill" id="f-vol-fill"></div></div>
         </div>
         <div class="player-like"><i class="bi bi-heart"></i></div>
         <button class="player-more-actions" type="button" aria-label="More actions"><i class="bi bi-three-dots"></i></button>
      </div>
   `;

	const el = footerInstance.getElement();
	const likeControl = el.querySelector(".player-like");
	const moreActionsButton = el.querySelector(".player-more-actions");
	likeControl?.setAttribute("role", "button");
	likeControl?.setAttribute("tabindex", "0");
	likeControl?.setAttribute("aria-label", "Like track");
	let isOpeningFullPlayer = false;
	let miniPointerStart = null;
	let suppressPlayerClick = false;
	let suppressPlayerClickTimer = null;
	el.style.touchAction = "none";
	const toggleFullPlayer = () => {
		if (isOpeningFullPlayer) return;
		isOpeningFullPlayer = true;
		import("@zecco/pages/Player/PlayerPage.js")
			.then(({ openPlayerOverlay, closePlayerOverlay }) => {
				if (document.getElementById("app")?.classList.contains("player-open-desktop")) closePlayerOverlay();
				else openPlayerOverlay();
			})
			.finally(() => { isOpeningFullPlayer = false; });
	};
	const onFooterClick = (event) => {
		if (suppressPlayerClick) {
			suppressPlayerClick = false;
			clearTimeout(suppressPlayerClickTimer);
			return;
		}
		if (
			!store.player.currentTrack ||
			event.target.closest("button, .player-like, .vol, .track")
		) return;
		toggleFullPlayer();
	};
	el.addEventListener("click", onFooterClick);
	const onMiniPointerDown = (event) => {
		if (
			event.button !== 0 ||
			!store.player.currentTrack ||
			event.target.closest("button, .player-like, .vol, .track")
		) return;
		miniPointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
		el.setPointerCapture(event.pointerId);
	};
	const onMiniPointerUp = (event) => {
		if (!miniPointerStart || miniPointerStart.id !== event.pointerId) return;
		const dx = event.clientX - miniPointerStart.x;
		const dy = event.clientY - miniPointerStart.y;
		miniPointerStart = null;
		if (dy < -30 && Math.abs(dy) > Math.abs(dx)) {
			suppressPlayerClick = true;
			clearTimeout(suppressPlayerClickTimer);
			suppressPlayerClickTimer = setTimeout(() => { suppressPlayerClick = false; }, 400);
			toggleFullPlayer();
		}
	};
	const onMiniPointerCancel = () => { miniPointerStart = null; };
	el.addEventListener("pointerdown", onMiniPointerDown);
	el.addEventListener("pointerup", onMiniPointerUp);
	el.addEventListener("pointercancel", onMiniPointerCancel);
	// The footer hides by sliding down AND collapsing its own grid row
	// (negative bottom margin equal to its height), so the page above
	// grows smoothly into the freed space. CSS needs the height for that.
	const heightObserver = new ResizeObserver(() => {
		el.style.setProperty("--footer-h", `${el.offsetHeight}px`);
	});
	heightObserver.observe(el);

	const thumb = el.querySelector("#f-thumb");
	const title = el.querySelector("#f-title");
	const artist = el.querySelector("#f-artist");
	const playBtn = el.querySelector("#btn-play");
	const shuffleBtn = el.querySelector("#btn-shuffle");
	const repeatBtn = el.querySelector("#btn-loop");

	const trackContainer = el.querySelector("#f-track-container");
	const progressFill = el.querySelector("#f-progress-fill");
	const curTimeEl = el.querySelector("#f-current-time");
	const totTimeEl = el.querySelector("#f-total-time");

	const volTrack = el.querySelector("#f-vol-track");
	const volFill = el.querySelector("#f-vol-fill");
	const volIcon = el.querySelector("#f-vol-icon i");

	// Long titles / artists scroll instead of wrapping or blowing out the layout
	const titleLine = createMarquee(title);
	const artistLine = createMarquee(artist);

	let animationFrameId = null;
	let isDraggingProgress = false;

	// ── Renderers: each one draws ONE thing, straight from store state ──

	const renderTrack = () => {
		const track = store.player.currentTrack;
		// no track (fresh load, or the store was cleared): footer stays hidden
		el.classList.toggle("player--empty", !track);
		const cover = track?.coverUrl ?? track?.cover ?? TRACK_COVER;
		if (thumb.getAttribute("src") !== cover) thumb.src = cover;
		titleLine.set(track ? (track.title ?? "—") : "No track selected");
		artistLine.set(track ? (track.artist ?? "—") : "Unknown artist");
		likeControl?.classList.toggle("liked", Boolean(track?.isLiked));
		likeControl?.setAttribute("aria-pressed", String(Boolean(track?.isLiked)));
		const icon = likeControl?.querySelector("i");
		if (icon) icon.className = `bi bi-heart${track?.isLiked ? "-fill" : ""}`;
	};

	const toggleLike = async () => {
		const track = store.player.currentTrack;
		if (!track?.uuid) return;
		if (!requireAuth("like tracks")) return;
		if (likeControl?.getAttribute("aria-busy") === "true") return;
		likeControl?.setAttribute("aria-busy", "true");
		try {
			const res = await trackService.likeTrack(track.uuid);
			track.isLiked = Boolean(res?.liked);
			renderTrack();
		} catch (error) {
			toast({ message: error?.message || "Couldn't update your likes.", type: "error" });
		} finally {
			likeControl?.setAttribute("aria-busy", "false");
		}
	};
	likeControl?.addEventListener("click", (event) => {
		event.stopPropagation();
		toggleLike();
	});
	likeControl?.addEventListener("keydown", (event) => {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			toggleLike();
		}
	});
	moreActionsButton?.addEventListener("click", (event) => {
		event.stopPropagation();
		const track = store.player.currentTrack;
		if (!track?.uuid) return;
		const artistUuid = track.user?.uuid ?? track.artistUuid;
		showOptionsMenu(moreActionsButton, {
			title: track.title || "Track options",
			actions: [
				{ label: "Add to playlist", icon: "bi-music-note-list", onClick: async () => {
					try {
						const response = await playlistService.getPicker(track.uuid);
						const playlists = response?.data ?? [];
						if (!playlists.length) {
							showPlaylistModal({ onCreate: async ({ name, description, visibility }) => {
								const created = await playlistService.create({ name, description, visibility });
								const playlistUuid = created?.data?.uuid;
								if (!playlistUuid) return;
								await playlistService.toggleTrack({ playlistUuid, trackUuid: track.uuid, action: "add" });
								toast({ message: `Added to "${name}"`, type: "success" });
							} });
							return;
						}
						showOptionsMenu(moreActionsButton, {
							title: "Add to playlist",
							actions: [
								...playlists.map((playlist) => ({
									label: String(playlist.name ?? "").replace(/[&<>\"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]),
									icon: playlist.hasTrack ? "bi-check-circle-fill" : "bi-plus-circle",
									onClick: async () => {
										try {
											await playlistService.toggleTrack({ playlistUuid: playlist.uuid, trackUuid: track.uuid, action: playlist.hasTrack ? "remove" : "add" });
											toast({ message: playlist.hasTrack ? `Removed from "${playlist.name}"` : `Added to "${playlist.name}"`, type: "success" });
										} catch { toast({ message: "Couldn't update that playlist", type: "error" }); }
									},
								})),
								{ label: "New playlist", icon: "bi-plus-lg", onClick: () => showPlaylistModal({ onCreate: async ({ name, description, visibility }) => {
									const created = await playlistService.create({ name, description, visibility });
									const playlistUuid = created?.data?.uuid;
									if (!playlistUuid) return;
									await playlistService.toggleTrack({ playlistUuid, trackUuid: track.uuid, action: "add" });
									toast({ message: `Added to "${name}"`, type: "success" });
								} }) },
							],
						});
					} catch { toast({ message: "Couldn't load your playlists", type: "error" }); }
				} },
				{ label: "Share", icon: "bi-share", onClick: async () => {
					const url = buildShareUrl("track", track.uuid);
					try {
						if (navigator.share) await navigator.share({ title: track.title, text: `${track.title} — ${track.artist}`, url });
						else { await navigator.clipboard.writeText(url); toast({ message: "Link copied", type: "success" }); }
						trackService.shareTrack(track.uuid, {}).catch(() => {});
					} catch (error) { if (error?.name !== "AbortError") toast({ message: "Couldn't share this track", type: "error" }); }
				} },
				{ label: "Go to artist", icon: "bi-person-circle", onClick: () => artistUuid && viewNavigate("/profile", { identifier: artistUuid }) },
				{ label: "Download", icon: "bi-download", onClick: async () => {
					if (!requireAuth("download songs")) return;
					try {
						const response = await trackService.getDownloadUrl(track.uuid);
						const url = response?.data?.downloadUrl;
						if (!url) throw new Error("No download url");
						const anchor = document.createElement("a");
						anchor.href = url;
						anchor.download = `${track.artist} - ${track.title}`.replace(/[\\/:*?"<>|]/g, "").trim() || "track";
						anchor.rel = "noopener";
						document.body.appendChild(anchor); anchor.click(); anchor.remove();
						toast({ message: "Download started", type: "success" });
					} catch { toast({ message: "Couldn't download this track", type: "error" }); }
				} },
				{ label: "Sleep timer", icon: "bi-moon-stars", onClick: () => openSleepTimerMenu(moreActionsButton) },
			],
		});
	});

	// Progress bar + times. While a track is loading the store reports
	// duration 0, so that's the "full shimmer" state. A mid-song rebuffer
	// keeps its position and only shimmers.
	const renderProgress = () => {
		if (isDraggingProgress) return;

		const { progress, duration, isLoading } = store.player;
		trackContainer.classList.toggle("shimmer-loading", isLoading);

		if (isLoading && !duration) {
			progressFill.style.width = "100%";
			setText(curTimeEl, "--:--");
			setText(totTimeEl, "--:--");
			return;
		}

		const pct = duration ? clamp01(progress / duration) * 100 : 0;
		progressFill.style.width = `${pct}%`;
		setText(curTimeEl, formatTime(progress));
		setText(totTimeEl, formatTime(duration));
	};

	const renderPlayButton = () => {
		const { isPlaying, isLoading } = store.player;
		const state = isLoading ? "loading" : isPlaying ? "playing" : "paused";
		if (playBtn.dataset.state === state) return;
		playBtn.dataset.state = state;
		playBtn.setAttribute("aria-busy", String(isLoading));
		playBtn.innerHTML = isLoading
			? SPINNER
			: `<i class="bi bi-${isPlaying ? "pause-fill" : "play-fill"}"></i>`;
	};

	const renderModes = () => {
		shuffleBtn.classList.toggle("active", store.player.isShuffle);

		const mode = store.player.repeatMode;
		repeatBtn.classList.toggle("active", mode !== "none");
		if (repeatBtn.dataset.mode !== mode) {
			repeatBtn.dataset.mode = mode;
			repeatBtn.innerHTML = `<i class="bi bi-repeat${mode === "one" ? "-1" : ""}"></i>`;
		}
	};

	const renderVolume = () => {
		const volume = store.player.volume;
		volFill.style.width = `${volume * 100}%`;
		if (volume === 0) volIcon.className = "bi bi-volume-mute-fill";
		else if (volume < 0.5) volIcon.className = "bi bi-volume-down-fill";
		else volIcon.className = "bi bi-volume-up-fill";
	};

	// ── Progress loop (smooth bar while audio plays) ────────────────
	const tick = () => {
		renderProgress();
		animationFrameId = requestAnimationFrame(tick);
	};

	const startProgressLoop = () => {
		if (!animationFrameId) animationFrameId = requestAnimationFrame(tick);
	};

	const stopProgressLoop = () => {
		if (!animationFrameId) return;
		cancelAnimationFrame(animationFrameId);
		animationFrameId = null;
	};

	const syncProgressLoop = () => {
		if (store.player.isPlaying) startProgressLoop();
		else stopProgressLoop();
	};

	// ── Seeking (pointer events: mouse, touch and pen, one code path) ──
	const calculateScrubPercentage = (clientX) => {
		const rect = trackContainer.getBoundingClientRect();
		return rect.width ? clamp01((clientX - rect.left) / rect.width) : 0;
	};

	const updateVisualScrub = (clientX) => {
		const duration = store.player.duration;
		const percentage = calculateScrubPercentage(clientX);
		progressFill.style.width = `${percentage * 100}%`;
		setText(curTimeEl, formatTime(percentage * duration));
	};

	trackContainer.style.touchAction = "none";

	const onSeekDown = (e) => {
		if (e.button !== 0) return;
		// nothing to seek in until the track's duration is known
		if (!store.player.currentTrack || !store.player.duration) return;
		store.player.ensureAudioContext();
		isDraggingProgress = true;
		trackContainer.setPointerCapture(e.pointerId);
		updateVisualScrub(e.clientX);
	};

	const onSeekMove = (e) => {
		if (isDraggingProgress) updateVisualScrub(e.clientX);
	};

	const onSeekUp = (e) => {
		if (!isDraggingProgress) return;
		isDraggingProgress = false;
		const duration = store.player.duration;
		if (duration) {
			store.player.seekTo(calculateScrubPercentage(e.clientX) * duration);
		}
		renderProgress();
	};

	const onSeekCancel = () => {
		if (!isDraggingProgress) return;
		isDraggingProgress = false;
		renderProgress();
	};

	// ── Volume (click AND drag) ─────────────────────────────────────
	let isDraggingVolume = false;
	volTrack.style.touchAction = "none";

	const setVolumeAt = (clientX) => {
		const rect = volTrack.getBoundingClientRect();
		if (!rect.width) return;
		store.player.volume = clamp01((clientX - rect.left) / rect.width);
	};

	const onVolDown = (e) => {
		if (e.button !== 0) return;
		isDraggingVolume = true;
		volTrack.setPointerCapture(e.pointerId);
		setVolumeAt(e.clientX);
	};
	const onVolMove = (e) => {
		if (isDraggingVolume) setVolumeAt(e.clientX);
	};
	const onVolEnd = () => {
		isDraggingVolume = false;
	};

	// ── Store subscriptions ─────────────────────────────────────────
	const subscriptions = [];
	const subscribe = (event, handler) => {
		store.player.on(event, handler);
		subscriptions.push([event, handler]);
	};

	subscribe("player_store:track_changed", () => {
		renderTrack();
		renderPlayButton();
		renderProgress();
		syncProgressLoop();
	});

	const onPlaybackStateChange = () => {
		renderPlayButton();
		renderProgress();
		syncProgressLoop();
	};
	subscribe("player_store:play_state_changed", onPlaybackStateChange);
	subscribe("player_store:track_loading", onPlaybackStateChange);

	// duration arrives after the track is ready; without this the total
	// time stayed 0:00 for a track that loaded paused
	subscribe("player_store:duration_changed", renderProgress);
	subscribe("player_store:seeked", renderProgress);
	subscribe("player_store:progress", () => {
		if (!animationFrameId) renderProgress(); // the loop covers it while playing
	});

	subscribe("player_store:volume_changed", renderVolume);
	subscribe("player_store:repeat_changed", renderModes);
	subscribe("player_store:queue_changed", renderModes); // also fires on shuffle

	// ── DOM listeners ───────────────────────────────────────────────
	const onClick = (e) => {
		if (e.target.closest("#btn-play")) {
			store.player.ensureAudioContext();
			store.player.togglePlay();
		}
		if (e.target.closest("#btn-next")) {
			store.player.ensureAudioContext();
			store.player.nextTrack();
		}
		if (e.target.closest("#btn-prev")) {
			store.player.ensureAudioContext();
			store.player.prevTrack();
		}
		if (e.target.closest("#btn-shuffle")) store.player.toggleShuffle();
		if (e.target.closest("#btn-loop")) store.player.toggleRepeat();
		if (e.target.closest("#f-vol-icon")) store.player.toggleMute();
	};
	el.addEventListener("click", onClick);

	trackContainer.addEventListener("pointerdown", onSeekDown);
	trackContainer.addEventListener("pointermove", onSeekMove);
	trackContainer.addEventListener("pointerup", onSeekUp);
	trackContainer.addEventListener("pointercancel", onSeekCancel);
	trackContainer.addEventListener("lostpointercapture", onSeekCancel);

	volTrack.addEventListener("pointerdown", onVolDown);
	volTrack.addEventListener("pointermove", onVolMove);
	volTrack.addEventListener("pointerup", onVolEnd);
	volTrack.addEventListener("pointercancel", onVolEnd);
	volTrack.addEventListener("lostpointercapture", onVolEnd);

	// ── Initial paint (mounted mid-playback is fine) ────────────────
	renderTrack();
	renderModes();
	renderVolume();
	renderPlayButton();
	renderProgress();
	syncProgressLoop();

	el.cleanup = () => {
		stopProgressLoop();
		clearTimeout(suppressPlayerClickTimer);
		heightObserver.disconnect();
		titleLine.destroy();
		artistLine.destroy();

		el.removeEventListener("click", onFooterClick);
		el.removeEventListener("click", onClick);
		el.removeEventListener("pointerdown", onMiniPointerDown);
		el.removeEventListener("pointerup", onMiniPointerUp);
		el.removeEventListener("pointercancel", onMiniPointerCancel);
		trackContainer.removeEventListener("pointerdown", onSeekDown);
		trackContainer.removeEventListener("pointermove", onSeekMove);
		trackContainer.removeEventListener("pointerup", onSeekUp);
		trackContainer.removeEventListener("pointercancel", onSeekCancel);
		trackContainer.removeEventListener("lostpointercapture", onSeekCancel);
		volTrack.removeEventListener("pointerdown", onVolDown);
		volTrack.removeEventListener("pointermove", onVolMove);
		volTrack.removeEventListener("pointerup", onVolEnd);
		volTrack.removeEventListener("pointercancel", onVolEnd);
		volTrack.removeEventListener("lostpointercapture", onVolEnd);

		for (const [event, handler] of subscriptions) {
			store.player.off(event, handler);
		}
		subscriptions.length = 0;
	};

	return el;
};

export default FooterDesktop;
