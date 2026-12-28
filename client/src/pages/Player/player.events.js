/** biome-ignore-all lint/suspicious/useIterableCallbackReturn: <> */
/** biome-ignore-all assist/source/organizeImports: <> */
import { store } from "@zecco/store/index.js";
import { router } from "@zecco/routes/router.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import defaultCover from "@zecco/assets/images/track-cover.png";
import { createMarquee } from "./marquee.js";
import { showOptionsMenu } from "@zecco/components/OptionsMenu/OptionsMenu";
import { buildTrackActions } from "@zecco/helpers/track-options.js";
import { openSleepTimerSheet } from "@zecco/utils/sleep-timer.helper.js";
import { isTrackLiked, toggleTrackLiked } from "@zecco/helpers/track-like.js";

/**
 * playerEvents — wires the footer mini player and the full player pages
 * to the PlayerStore.
 *
 * One rule keeps everything in sync:
 *   The UI never keeps its own copy of player state. Every handler either
 *   (a) tells the store to do something, or (b) re-renders FROM the store.
 *
 * What changed vs the previous version
 * ────────────────────────────────────
 *  1. Shuffle / repeat / volume / play / loading are now rendered from store
 *     state, on every relevant event AND on mount (before, shuffle + repeat
 *     were only synced once at mount, so they never reflected clicks).
 *  2. The queue panel renders the WHOLE queue in a fixed order and only
 *     moves a highlight on next/prev (it used to list only upcoming tracks,
 *     so every skip made rows vanish). It is rebuilt from scratch each time
 *     (the old code destroyed its own empty-state node via innerHTML).
 *  3. Track titles / artists / covers are HTML-escaped before going into
 *     innerHTML (user-uploaded titles could inject markup).
 *  4. Queue rows play by uuid through one delegated click listener, so an
 *     index that went stale after a queue change can't play the wrong song.
 *  5. `$()` is scoped to this instance's root. Before, the mini player
 *     could grab the FULL player's seek/volume bars through a document
 *     fallback and double-handle every click.
 *  6. The play button is no longer disabled while loading, so the user can
 *     cancel (the store now understands "pause while loading").
 *  7. Progress UI resets on track change (it used to show the old track's
 *     position/duration until playback started) and reacts to the store's
 *     new `duration_changed` event.
 *  8. Seek bar scrubs visually while dragging and commits ONE seek on
 *     release. The rAF loop no longer fights the thumb.
 *  9. Artwork fallback is reset between tracks, and the cover field accepts
 *     both `cover` and `coverUrl` (the store's Media Session used coverUrl).
 * 10. Keyboard: ignores key-repeat and focused buttons for Space, and
 *     ignores Ctrl/Alt/Meta combos.
 * 11. Swipe-down-to-collapse ignores sliders, the queue view and mostly
 *     horizontal swipes (scrubbing used to be able to collapse the player).
 * 12. Toasts for blocked / failed playback are de-duplicated so the mini
 *     and full player instances don't both fire one.
 */

// ── Module helpers ───────────────────────────────────────────

const SPINNER = `
	<svg class="player-spinner" width="18" height="18" viewBox="0 0 24 24" fill="none"
		style="animation: spin 1s linear infinite;">
		<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2.5"
			stroke-dasharray="45" stroke-linecap="round"/>
	</svg>`;

const ARTWORK_IMG_SELECTOR =
	".player-thumb-image, #dfp-artwork-img, #mfp-artwork-img, #dfp-queue-now-img, #mfp-queue-now-img";

const escapeHtml = (value = "") =>
	String(value).replace(
		/[&<>"']/g,
		(c) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[c],
	);

const formatTime = (seconds = 0) => {
	const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
	const s = Math.floor(safe);
	const m = Math.floor(s / 60);
	return `${m}:${(s % 60).toString().padStart(2, "0")}`;
};

const trackCover = (track) => track?.coverUrl ?? track?.cover ?? defaultCover;

const clamp01 = (n) => Math.min(1, Math.max(0, n));

// The mini player and the full player both subscribe to the store. Without
// this, one blocked-play event would show two identical toasts.
const lastToastAt = new Map();
const notifyOnce = (key, options) => {
	const now = Date.now();
	if (now - (lastToastAt.get(key) ?? 0) < 1000) return;
	lastToastAt.set(key, now);
	toast(options);
};

// Re-find an element if the DOM it pointed at was replaced.
const lazy = (find) => {
	let el = null;
	return () => (el?.isConnected ? el : (el = find()));
};

// ── Main ─────────────────────────────────────────────────────

export const playerEvents = (
	root,
	{ isMini = false, isMobile = false, collapse = null, view = "player" } = {},
) => {
	if (!root) return;
	let queueOnly = isMobile && !isMini && view === "queue";
	let queueView = null;
	const closeQueueView = () => {
		queueView?.classList.remove("active-mfp-view");
		queueView?.style.removeProperty("transform");
		queueView?.style.removeProperty("transition");
		queueView?.closest(".mobile-full-player")?.classList.remove("queue-sheet-open");
		if (queueOnly && typeof collapse === "function") collapse();
	};

	// Scoped lookup. Full-player ids (dfp-/mfp-) are NEVER resolved outside
	// this root. Only the mini player may fall back to the document, and only
	// for its own ids.
	const $ = (id) =>
		root.querySelector(`#${id}`) ??
		(isMini && !/^(dfp|mfp)-/.test(id) ? document.getElementById(id) : null);

	const player = () => store.player;
	const sub = (event, handler) =>
		store.player.on(`player_store:${event}`, handler);

	const goBack = () => {
		if (collapse) collapse();
		else router.replace("/");
	};

	// ── Marquee: long titles / artists scroll instead of wrapping ─
	// Only the full player's own text. The mini player's markup is left alone.
	const marquees = new Map();
	const MARQUEE_SELECTOR =
		"#dfp-track-title, #dfp-track-artist, #mfp-track-title, #mfp-track-artist, " +
		"#dfp-queue-now-title, #dfp-queue-now-artist, #mfp-queue-now-title, #mfp-queue-now-artist";

	const setLine = (el, text) => {
		if (!el.matches(MARQUEE_SELECTOR)) {
			el.textContent = text;
			return;
		}
		let m = marquees.get(el);
		if (!m) {
			m = createMarquee(el);
			marquees.set(el, m);
		}
		m.set(text);
	};

	// Desktop queue overlay: returns true if it closed something (for Escape)
	let closeDesktopQueue = () => false;

	// ── RAF progress loop ──────────────────────────────────────
	let rafId = null;
	let isScrubbing = false; // while true, the loop must not touch the bar

	const startProgressLoop = () => {
		if (rafId) return;
		const tick = () => {
			updateProgress();
			rafId = requestAnimationFrame(tick);
		};
		rafId = requestAnimationFrame(tick);
	};

	const stopProgressLoop = () => {
		if (!rafId) return;
		cancelAnimationFrame(rafId);
		rafId = null;
	};

	// ── Progress rendering ─────────────────────────────────────
	const progressFill = lazy(() =>
		isMini
			? ($("player-track-fill") ?? root.querySelector(".track-fill"))
			: ($("dfp-progress-fill") ?? $("mfp-progress-fill")),
	);
	const progressCurrent = lazy(() =>
		isMini
			? root.querySelector(".time")
			: ($("dfp-time-current") ?? $("mfp-time-current")),
	);
	const progressTotal = lazy(() =>
		isMini ? null : ($("dfp-time-total") ?? $("mfp-time-total")),
	);

	const setText = (el, text) => {
		if (el && el.textContent !== text) el.textContent = text;
	};

	// Pure renderer: give it numbers, it draws them. Zero duration (track
	// still loading) draws an empty bar instead of leaving stale values.
	const renderProgress = (progress, duration) => {
		const pct = duration
			? Math.min(100, Math.max(0, (progress / duration) * 100))
			: 0;

		const fill = progressFill();
		if (fill) fill.style.width = `${pct}%`;

		setText(progressCurrent(), formatTime(progress));
		setText(progressTotal(), formatTime(duration));
	};

	const updateProgress = () => {
		if (isScrubbing) return;
		renderProgress(player().progress, player().duration);
	};

	// ── Track info ─────────────────────────────────────────────
	const updateTrackInfo = (track) => {
		if (!track) return;

		const cover = trackCover(track);
		const ambientLayers = [$("dfp-ambient-a"), $("dfp-ambient-b")].filter(
			Boolean,
		);
		if (ambientLayers.length) {
			const active = ambientLayers.find((layer) =>
				layer.classList.contains("is-active"),
			);
			const next =
				ambientLayers.find((layer) => layer !== active) ?? ambientLayers[0];
			const imageUrl = `url("${String(cover).replace(/["\\\n\r]/g, "\\$&")}")`;
			if (next.style.backgroundImage !== imageUrl) {
				next.style.backgroundImage = imageUrl;
				next.classList.add("is-active");
				active?.classList.remove("is-active");
			}
		}
		root.querySelectorAll(ARTWORK_IMG_SELECTOR).forEach((img) => {
			if (img.getAttribute("src") !== cover) img.src = cover;
			img.style.display = "block";
			// the inline onerror may have revealed the fallback icon for a
			// previous track; hide it again
			const fallback = img.nextElementSibling;
			if (
				fallback?.matches(".dfp-artwork-fallback, .mfp-artwork-fallback")
			) {
				fallback.style.display = "none";
			}
		});

		root
			.querySelectorAll(
				".player-title, #dfp-track-title, #mfp-track-title, #dfp-queue-now-title, #mfp-queue-now-title",
			)
			.forEach((el) => {
				setLine(el, track.title ?? "—");
			});

		root
			.querySelectorAll(
				".player-artist, #dfp-track-artist, #dfp-queue-now-artist, #mfp-queue-now-artist",
			)
			.forEach((el) => {
				setLine(el, track.artist ?? "—");
			});

		// mobile shows "Artist · Genre" on one line
		const mobileArtist = $("mfp-track-artist");
		if (mobileArtist) {
			setLine(
				mobileArtist,
				track.genre
					? `${track.artist ?? "—"} · ${track.genre}`
					: (track.artist ?? "—"),
			);
		}

		const genreLabel = $("dfp-track-genre");
		if (genreLabel) {
			genreLabel.textContent = track.genre ?? "";
			genreLabel.style.display = track.genre ? "inline-block" : "none";
		}
		renderLikeState(track);
	};

	const renderLikeState = (track = player().currentTrack) => {
		const liked = isTrackLiked(track);
		root
			.querySelectorAll("#dfp-like-btn, #mfp-like-btn, .player-like")
			.forEach((button) => {
				button.dataset.trackLikeUuid = track?.uuid ?? "";
				button.classList.toggle("liked", liked);
				button.setAttribute("aria-pressed", String(liked));
				const icon = button.querySelector("i");
				if (icon) icon.className = `bi bi-heart${liked ? "-fill" : ""}`;
			});
	};
	const toggleCurrentTrackLike = async (button) => {
		const track = player().currentTrack;
		if (!track?.uuid) return;
		if (button?.disabled) return;
		if (button) button.disabled = true;
		try {
			await toggleTrackLiked(track);
			renderLikeState(track);
		} catch (error) {
			toast({
				message: error?.message || "Couldn't update your likes.",
				type: "error",
			});
		} finally {
			if (button) button.disabled = false;
		}
	};

	root.addEventListener("click", (event) => {
		const likeButton = event.target.closest(
			"#dfp-like-btn, #mfp-like-btn, .player-like",
		);
		if (!likeButton || !root.contains(likeButton)) return;
		event.stopPropagation();
		toggleCurrentTrackLike(likeButton);
	});

	// ── Play button (play / pause / spinner) ───────────────────
	// One function derives the whole look from store state, so the loading
	// spinner and the play/pause icon can never overwrite each other.
	const renderPlayButtons = () => {
		const { isPlaying, isLoading } = player();
		const state = isLoading ? "loading" : isPlaying ? "playing" : "paused";

		root
			.querySelectorAll(
				"#dfp-play-btn, #mfp-play-btn, #mfp-queue-play-btn, .ctrl.main",
			)
			.forEach((btn) => {
				if (btn.dataset.state === state) return;
				btn.dataset.state = state;
				btn.setAttribute("aria-busy", String(isLoading));

				if (isLoading) {
					btn.innerHTML = SPINNER;
					return;
				}

				btn.setAttribute("aria-label", isPlaying ? "Pause" : "Play");
				const iconId = btn.id ? btn.id.replace("btn", "icon") : "";
				btn.innerHTML = `<i class="bi ${isPlaying ? "bi-pause-fill" : "bi-play-fill"}"${
					iconId ? ` id="${iconId}"` : ""
				}></i>`;
			});

		// lets CSS pause the EQ bars when nothing is playing
		root.classList.toggle("player-is-playing", isPlaying);
		queueActionRoot?.classList.toggle("is-paused", !isPlaying);

		if (isPlaying) startProgressLoop();
		else stopProgressLoop();
	};

	// ── Shuffle / Repeat / Volume ──────────────────────────────
	const syncShuffleBtn = () => {
		const on = player().isShuffle;
		root
			.querySelectorAll("#dfp-shuffle-btn, #mfp-shuffle-btn, .ctrl-shuffle")
			.forEach((btn) => {
				btn.classList.toggle("active", on);
				btn.setAttribute("aria-pressed", String(on));
			});
	};

	const syncRepeatBtn = () => {
		const mode = player().repeatMode;
		root
			.querySelectorAll("#dfp-repeat-btn, #mfp-repeat-btn, .ctrl-repeat")
			.forEach((btn) => {
				btn.classList.toggle("active", mode !== "none");
				btn.setAttribute("aria-pressed", String(mode !== "none"));
				const icon = btn.querySelector("i");
				if (icon) {
					icon.className =
						mode === "one" ? "bi bi-repeat-1" : "bi bi-repeat";
				}
			});
	};

	const syncVolume = () => {
		const vol = player().volume;

		const miniFill = root.querySelector(".vol-fill");
		if (miniFill) miniFill.style.width = `${vol * 100}%`;

		const fill = $("dfp-vol-fill");
		if (fill) fill.style.width = `${vol * 100}%`;

		// left speaker icon shows the muted state
		const lowIcon = root.querySelector(".dfp-vol-icon");
		if (lowIcon) {
			lowIcon.classList.toggle("bi-volume-mute", vol === 0);
			lowIcon.classList.toggle("bi-volume-down", vol > 0);
		}
	};

	// ── Queue panel ────────────────────────────────────────────
	const queueListEl = isMini
		? null
		: ($("dfp-queue-list") ?? $("mfp-queue-list"));
	const queueActionRoot = queueListEl?.closest("#dfp-queue, #mfp-queue-view") ?? queueListEl;
	const queueWindowSize = 50;
	let renderedQueueCount = queueWindowSize;
	let lastQueueSource = null;
	let lastQueueSignature = null;
	let lastRenderedSignature = null;
	let hasCenteredQueue = false;
	let queuePointerDown = false;
	let userScrollUntil = 0;

	const renderQueueItem = (track, i, prefix, currentIndex, hasTrack) => {
		const state = hasTrack && i === currentIndex ? "is-current" : i < currentIndex ? "is-played" : "";
		const duration = Number(track.duration ?? track.durationSeconds ?? 0);
		const moreButton = `<button class="${prefix}-qi-more" aria-label="More actions for ${escapeHtml(track.title ?? "track")}"><i class="bi bi-three-dots"></i></button>`;
		const trailing = prefix === "dfp"
			? `<span class="dfp-qi-dur">${duration ? formatTime(duration) : "--:--"}</span>${moreButton}`
			: `<span class="mfp-qi-trailing"><span class="mfp-qi-dur">${duration ? formatTime(duration) : "--:--"}</span>${moreButton}</span>`;
		return `<div class="${prefix}-queue-item ${state}" data-index="${i}" data-uuid="${escapeHtml(track.uuid)}"${state === "is-current" ? ' aria-current="true"' : ""}>
			<div class="${prefix}-qi-cover"><img src="${escapeHtml(trackCover(track))}" alt="" onerror="this.style.display='none'" />
				${prefix === "dfp" ? `<i class="dfp-qi-play bi bi-play-fill" aria-hidden="true"></i>` : ""}
				${prefix === "dfp" && state === "is-current" ? `<div class="dfp-eq" aria-hidden="true"><div class="dfp-eq-bar"></div><div class="dfp-eq-bar"></div><div class="dfp-eq-bar"></div></div>` : ""}
				${prefix === "mfp" && state === "is-current" ? `<div class="mfp-eq" aria-hidden="true"><div class="mfp-eq-bar"></div><div class="mfp-eq-bar"></div><div class="mfp-eq-bar"></div></div>` : ""}
			</div>
			<div class="${prefix}-qi-info"><div class="${prefix}-qi-title">${escapeHtml(track.title ?? "—")}</div><div class="${prefix}-qi-artist">${escapeHtml(track.artist ?? "—")}</div></div>
			${trailing}</div>`;
	};
	const renderQueueMoreButton = (unrenderedCount) => {
		if (unrenderedCount <= 0) return "";
		const nextCount = Math.min(queueWindowSize, unrenderedCount);
		return `<button class="dfp-queue-more" type="button">Show ${nextCount} more · ${Math.max(0, unrenderedCount - nextCount)} left</button>`;
	};

	const updateQueuePanel = ({
		preserveScroll = false,
		scrollToCurrent = false,
	} = {}) => {
		if (!queueListEl) return;

		// derive the CSS prefix from the list we actually found, not from
		// a flag the caller might get wrong
		const prefix = queueListEl.id.startsWith("mfp") ? "mfp" : "dfp";

		const queue = player().queue; // already a copy
		const index = player().queueIndex ?? 0;
		const hasTrack = !!player().currentTrack;
		const current = player().currentTrack;
		const source = player().queueSource;
		const queueSignature = queue.map((track) => track.uuid).join("\u001f");
		const resetWindow = source !== lastQueueSource || queueSignature !== lastQueueSignature;
		if (resetWindow) renderedQueueCount = queueWindowSize;
		lastQueueSource = source;
		lastQueueSignature = queueSignature;
		const trackCount = `${queue.length} track${queue.length === 1 ? "" : "s"}`;
		const remaining = queue.slice(index + 1);
		const durations = remaining.map((track) => Number(track.duration ?? track.durationSeconds ?? 0));
		let countLabel = trackCount;
		if (remaining.length && durations.every((duration) => Number.isFinite(duration) && duration > 0)) {
			const minutes = Math.ceil(durations.reduce((total, duration) => total + duration, 0) / 60);
			const timeLabel = minutes >= 60
				? `${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ""}`
				: `${minutes} min`;
			countLabel += ` · ${timeLabel} left`;
		}
		setText($("dfp-queue-count"), countLabel);
		setText($("dfp-queue-source"), source);
		setText(
			$("mfp-queue-count"),
			countLabel,
		);
		if (prefix === "mfp")
			setText($("mfp-queue-source"), source);
		const desktopCurrentRow = $("dfp-queue")?.querySelector(".dfp-now-playing");
		if (desktopCurrentRow) {
			desktopCurrentRow.hidden = true;
			if (current) {
				desktopCurrentRow.dataset.index = String(index);
				desktopCurrentRow.dataset.uuid = current.uuid ?? "";
				const duration = Number(current.duration ?? current.durationSeconds ?? 0);
				setText($("dfp-queue-now-duration"), duration ? formatTime(duration) : "--:--");
			}
		}
		const currentCover = $("mfp-queue-now-img");
		if (currentCover && current) currentCover.src = trackCover(current);
		setText($("mfp-queue-now-title"), current?.title ?? "—");
		setText($("mfp-queue-now-artist"), current?.artist ?? "—");

		const previousScroll = queueListEl.scrollTop;

		const totalRows = queue.length;
		const rowStart = 0;
		const visibleCount = Math.min(Math.max(renderedQueueCount, index + 1 + queueWindowSize), totalRows);
		renderedQueueCount = visibleCount;
		const renderSignature = `${queueSignature}\u001e${source ?? ""}\u001e${visibleCount}`;
		const body = totalRows
			? `${queue.slice(rowStart, rowStart + visibleCount).map((track, i) => renderQueueItem(track, i, prefix, index, hasTrack)).join("")}${renderQueueMoreButton(totalRows - visibleCount)}`
			: `<div class="${prefix}-queue-empty"><i class="bi bi-music-note-list"></i><span>Nothing up next</span></div>`;

		const rowsExist = queueListEl.querySelector(`.${prefix}-queue-item`);
		const didRender = renderSignature !== lastRenderedSignature || (!rowsExist && totalRows);
		if (didRender) {
			queueListEl.innerHTML = body;
			lastRenderedSignature = renderSignature;
		}
		queueListEl.querySelectorAll(`.${prefix}-queue-item`).forEach((row) => {
			const rowIndex = Number(row.dataset.index);
			const isCurrent = hasTrack && rowIndex === index;
			row.classList.toggle("is-current", isCurrent);
			row.classList.toggle("is-played", hasTrack && rowIndex < index);
			if (isCurrent) row.setAttribute("aria-current", "true");
			else row.removeAttribute("aria-current");
			const cover = row.querySelector(`.${prefix}-qi-cover`);
			if (!cover) return;
			const eqClass = `${prefix}-eq`;
			let eq = cover.querySelector(`.${eqClass}`);
			if (isCurrent && !eq) {
				eq = document.createElement("div");
				eq.className = eqClass;
				eq.setAttribute("aria-hidden", "true");
				eq.innerHTML = `<div class="${prefix}-eq-bar"></div><div class="${prefix}-eq-bar"></div><div class="${prefix}-eq-bar"></div>`;
				cover.append(eq);
			} else if (!isCurrent && eq) eq.remove();
		});

		if (scrollToCurrent && (queuePointerDown || Date.now() < userScrollUntil)) return;
		if (scrollToCurrent && !hasCenteredQueue) {
			const row = queueListEl.querySelector(".is-current");
			if (row) {
				const listRect = queueListEl.getBoundingClientRect();
				const rowRect = row.getBoundingClientRect();
				queueListEl.scrollTop += rowRect.top - listRect.top - (listRect.height - rowRect.height) / 2;
				hasCenteredQueue = true;
			}
		} else if (scrollToCurrent) {
			const row = queueListEl.querySelector(".is-current");
			if (row) {
				const rowRect = row.getBoundingClientRect();
				const listRect = queueListEl.getBoundingClientRect();
				if (rowRect.top < listRect.top || rowRect.bottom > listRect.bottom) {
					const delta = rowRect.top < listRect.top ? rowRect.top - listRect.top : rowRect.bottom - listRect.bottom;
					queueListEl.scrollBy({ top: delta, behavior: "smooth" });
				}
			}
		}
		if (preserveScroll && didRender) queueListEl.scrollTop = previousScroll;
	};
	const markQueueUserScroll = () => { userScrollUntil = Date.now() + 700; };
	const onQueuePointerDown = () => { queuePointerDown = true; };
	const onQueuePointerEnd = () => { queuePointerDown = false; };
	queueListEl?.addEventListener("wheel", markQueueUserScroll, { passive: true });
	queueListEl?.addEventListener("touchstart", markQueueUserScroll, { passive: true });
	queueListEl?.addEventListener("pointerdown", onQueuePointerDown);
	queueListEl?.addEventListener("pointerup", onQueuePointerEnd);
	queueListEl?.addEventListener("pointercancel", onQueuePointerEnd);

	// One delegated listener instead of one per row per render.
	queueActionRoot?.addEventListener("click", (e) => {
		const moreRowsButton = e.target.closest(".dfp-queue-more");
		if (moreRowsButton && queueListEl?.contains(moreRowsButton)) {
			const prefix = queueListEl.id.startsWith("mfp") ? "mfp" : "dfp";
			const queue = player().queue;
			const currentIndex = player().queueIndex ?? 0;
			const totalRows = queue.length;
			const currentCount = Math.min(renderedQueueCount, totalRows);
			const rowStart = 0;
			const nextCount = Math.min(queueWindowSize, totalRows - currentCount);
			if (!nextCount) return;
			renderedQueueCount += nextCount;
			moreRowsButton.remove();
			const html = queue.slice(rowStart + currentCount, rowStart + currentCount + nextCount)
				.map((track, offset) => renderQueueItem(track, rowStart + currentCount + offset, prefix, currentIndex, !!player().currentTrack))
				.join("");
			queueListEl.insertAdjacentHTML("beforeend", `${html}${renderQueueMoreButton(totalRows - renderedQueueCount)}`);
			lastRenderedSignature = `${queue.map((track) => track.uuid).join("\u001f")}\u001e${player().queueSource ?? ""}\u001e${renderedQueueCount}`;
			return;
		}
		const item = e.target.closest("[data-uuid]");
		if (!item || !queueActionRoot.contains(item)) return;
		const moreButton = e.target.closest(".dfp-qi-more, .mfp-qi-more");
		if (moreButton) {
			e.stopPropagation();
			const track = player().queue[Number(item.dataset.index)];
			if (!track?.uuid) return;
			showOptionsMenu(moreButton, {
				...buildTrackActions(track, { section: "player", anchorEl: moreButton }),
			});
			return;
		}
		if (
			e.target.closest(
				".dfp-qi-more, .mfp-qi-more, .dfp-qi-drag, .mfp-qi-drag",
			)
		)
			return;
		if (
			queueListEl.id.startsWith("mfp") &&
			Number(item.dataset.index) === player().queueIndex
		) {
			closeQueueView();
			return;
		}

		// MOBILE-CRITICAL: synchronous, before any async work
		player().ensureAudioContext();

		const play = queueListEl.id.startsWith("mfp")
			? player().playAt(Number(item.dataset.index))
			: player().playByUuid(item.dataset.uuid);
		play.catch(() => {
			notifyOnce("change-error", {
				message: "Error changing tracks",
				type: "error",
			});
		});
	});

	// ── Store event subscriptions ──────────────────────────────
	const unsubs = [
		sub("play_state_changed", renderPlayButtons),
		sub("track_loading", renderPlayButtons),

		sub("track_changed", (track) => {
			if (!track) {
				// store was cleared: nothing left to show
				renderProgress(0, 0);
				renderPlayButtons();
				updateQueuePanel();
				if (!isMini) goBack();
				return;
			}
			updateTrackInfo(track);
			updateQueuePanel({ scrollToCurrent: true });
			updateProgress(); // the store reports 0 while the new track loads
		}),

		sub("duration_changed", updateProgress),
		sub("progress", () => {
			// the rAF loop handles it while playing; this covers paused states
			if (!rafId) updateProgress();
		}),
		sub("seeked", updateProgress),

		sub("volume_changed", syncVolume),
		sub("repeat_changed", syncRepeatBtn),

		// queue_changed also fires for shuffle toggles
		sub("queue_changed", () => {
			syncShuffleBtn();
			updateQueuePanel({ preserveScroll: true });
		}),

		sub("play_blocked", () => {
			notifyOnce("play-blocked", {
				message: "Tap play to start audio",
				type: "info",
				duration: 3000,
			});
		}),

		sub("playback_error", ({ track, offline } = {}) => {
			notifyOnce("playback-error", {
				message: offline
					? "You're offline. Playback will resume when you're back online"
					: `Couldn't play ${track?.title ?? "this track"}`,
				type: "error",
				duration: 3000,
			});
		}),
	];

	// ── Smart playback fallback ────────────────────────────────
	// Play pressed with no track loaded: try the first available track.
	const handlePlayWithoutTrack = async () => {
		const homeData = window.__homePageData ?? null;

		const pools = [
			homeData?.newUploads,
			homeData?.trending,
			homeData?.topTracks,
			homeData?.trendingTracks,
			homeData?.newThisWeek,
			homeData?.popularRightNow,
			homeData?.recentPlays,
			homeData?.liked,
			homeData?.genreRecs,
		].filter(Boolean);

		for (const pool of pools) {
			if (Array.isArray(pool) && pool.length > 0) {
				const firstTrack = pool[0];
				if (firstTrack?.uuid) {
					try {
						await player().loadTrack(firstTrack);
						toast({
							message: `Now playing ${firstTrack.title}`,
							type: "success",
							duration: 2000,
						});
						return;
					} catch (err) {
						console.error("[playerEvents] Fallback play error:", err);
					}
				}
			}
		}

		toast({
			message: "Pick a song from Discover to start playing",
			type: "info",
			duration: 3000,
		});
		router.navigate("/?tab=discover");
	};

	const togglePlayOrFallback = () => {
		// MUST be the very first call (iOS gesture rule)
		player().ensureAudioContext();
		if (!player().currentTrack) handlePlayWithoutTrack();
		else player().togglePlay();
	};

	// ── Play / Pause ───────────────────────────────────────────
	root
		.querySelectorAll(
			"#dfp-play-btn, #mfp-play-btn, #mfp-queue-play-btn, .ctrl.main",
		)
		.forEach((btn) => {
			btn.addEventListener("click", togglePlayOrFallback);
		});

	// ── Next / Prev ────────────────────────────────────────────
	const changeTrack = (direction) => {
		player().ensureAudioContext();
		if (direction === "next") player().nextTrack();
		else player().prevTrack();
	};
	root.querySelectorAll("#dfp-next-btn, .ctrl-next").forEach((btn) => {
		btn.addEventListener("click", () => {
			player().ensureAudioContext();
			player().nextTrack();
		});
	});
	$("mfp-next-btn")?.addEventListener("click", () => changeTrack("next"));

	root.querySelectorAll("#dfp-prev-btn, .ctrl-prev").forEach((btn) => {
		btn.addEventListener("click", () => {
			player().ensureAudioContext();
			player().prevTrack();
		});
	});
	$("mfp-prev-btn")?.addEventListener("click", () => changeTrack("prev"));

	// ── Shuffle / Repeat ───────────────────────────────────────
	// No manual class toggling here: the store emits an event and the
	// subscriptions above re-render the buttons.
	root
		.querySelectorAll("#dfp-shuffle-btn, #mfp-shuffle-btn")
		.forEach((btn) => {
			btn.addEventListener("click", () => player().toggleShuffle());
		});

	root.querySelectorAll("#dfp-repeat-btn, #mfp-repeat-btn").forEach((btn) => {
		btn.addEventListener("click", () => player().toggleRepeat());
	});

	// ── Seek bar ───────────────────────────────────────────────
	// Drag = preview only. Release = one real seek. This avoids hammering
	// audio.currentTime (stutter on streams) and stops the rAF loop from
	// fighting the thumb.
	const progressTrack =
		$("dfp-progress-bar") ??
		$("mfp-progress-bar") ??
		root.querySelector(".track");

	if (progressTrack) {
		// without this, touch drags become page pans and fire pointercancel
		progressTrack.style.touchAction = "none";

		const pctAt = (clientX) => {
			const rect = progressTrack.getBoundingClientRect();
			return rect.width ? clamp01((clientX - rect.left) / rect.width) : 0;
		};

		const preview = (clientX) => {
			const dur = player().duration;
			renderProgress(pctAt(clientX) * dur, dur);
		};

		progressTrack.addEventListener("pointerdown", (e) => {
			if (e.button !== 0) return;
			player().ensureAudioContext();
			isScrubbing = true;
			progressTrack.setPointerCapture(e.pointerId);
			preview(e.clientX);
		});

		progressTrack.addEventListener("pointermove", (e) => {
			if (isScrubbing) preview(e.clientX);
		});

		progressTrack.addEventListener("pointerup", (e) => {
			if (!isScrubbing) return;
			isScrubbing = false;
			const dur = player().duration;
			if (dur) player().seekTo(pctAt(e.clientX) * dur);
			updateProgress();
		});

		const cancelScrub = () => {
			if (!isScrubbing) return;
			isScrubbing = false;
			updateProgress();
		};
		progressTrack.addEventListener("pointercancel", cancelScrub);
		progressTrack.addEventListener("lostpointercapture", cancelScrub);
	}

	// ── Volume bar ─────────────────────────────────────────────
	const volumeTrack = isMobile
		? null
		: ($("dfp-vol-bar") ?? root.querySelector(".vol-track"));

	if (volumeTrack) {
		let isVolScrubbing = false;
		volumeTrack.style.touchAction = "none";

		const setVolumeAt = (clientX) => {
			const rect = volumeTrack.getBoundingClientRect();
			if (!rect.width) return;
			player().volume = clamp01((clientX - rect.left) / rect.width);
		};

		volumeTrack.addEventListener("pointerdown", (e) => {
			if (e.button !== 0) return;
			isVolScrubbing = true;
			volumeTrack.setPointerCapture(e.pointerId);
			setVolumeAt(e.clientX);
		});

		volumeTrack.addEventListener("pointermove", (e) => {
			if (isVolScrubbing) setVolumeAt(e.clientX);
		});

		const endVolScrub = () => {
			isVolScrubbing = false;
		};
		volumeTrack.addEventListener("pointerup", (e) => {
			if (!isVolScrubbing) return;
			setVolumeAt(e.clientX);
			endVolScrub();
		});
		volumeTrack.addEventListener("pointercancel", endVolScrub);
		volumeTrack.addEventListener("lostpointercapture", endVolScrub);
	}

	// ── Mute toggle ────────────────────────────────────────────
	root.querySelectorAll(".vol-icon, .dfp-vol-icon").forEach((icon) => {
		icon.addEventListener("click", () => player().toggleMute());
	});

	// ── Mini player → full player ──────────────────────────────
	if (isMini) {
		const openFullPlayer = () => {
			if (player().currentTrack) {
				import("@zecco/pages/Player/PlayerPage.js").then(
					({ openPlayerOverlay }) => openPlayerOverlay(),
				);
			}
		};
		const mobileMiniPlayer = root.closest("#mini-player");
		if (mobileMiniPlayer) {
			mobileMiniPlayer.addEventListener("click", (e) => {
				if (!e.target.closest(".mini-player-ctrl")) openFullPlayer();
			});
		}

		root
			.querySelector(".player-thumb")
			?.addEventListener("click", openFullPlayer);
		root
			.querySelector(".player-title")
			?.addEventListener("click", openFullPlayer);
		root
			.querySelector(".mini-player-row-wrap")
			?.addEventListener("click", (e) => {
				// don't open when tapping control buttons
				if (
					!e.target.closest(".ctrl") &&
					!e.target.closest(".player-like")
				) {
					openFullPlayer();
				}
			});
	}

	// ── Full player navigation ─────────────────────────────────
	$("dfp-back-btn")?.addEventListener("click", goBack);
	// same destination as the desktop back button and swipe-down
	$("mfp-collapse-btn")?.addEventListener("click", goBack);
	const mobileMoreButton = $("mfp-more-btn");
	mobileMoreButton?.addEventListener("click", () => {
		const track = player().currentTrack;
		if (!track?.uuid) return;
		const sleepRemaining = player().sleepTimeRemaining;
		const sleepLabel =
			sleepRemaining > 0
				? `Sleep timer · ${Math.ceil(sleepRemaining / 60000)} min left`
				: "Sleep timer";
		const trackMenu = buildTrackActions(track, {
			section: "player",
			anchorEl: mobileMoreButton,
		});
		const deleteIndex = trackMenu.actions.findIndex((action) => action.danger);
		trackMenu.actions.splice(deleteIndex < 0 ? trackMenu.actions.length : deleteIndex, 0, {
			label: sleepLabel,
			icon: "bi-moon-stars",
			onClick: openSleepTimerSheet,
		});
		showOptionsMenu(mobileMoreButton, {
			...trackMenu,
		});
	});

	// ── Mobile queue panel ─────────────────────────────────────
	queueView = $("mfp-queue-view");
	const mobileFullPlayer = root.querySelector(".mobile-full-player");
	if (queueOnly) {
		mobileFullPlayer?.setAttribute("data-queue-only", "true");
		mobileFullPlayer?.classList.add("queue-sheet-open");
		root.querySelector("#mfp-player-view")?.setAttribute("hidden", "");
	}
	const showPlayerView = () => {
		queueOnly = false;
		mobileFullPlayer?.removeAttribute("data-queue-only");
		mobileFullPlayer?.classList.remove("queue-sheet-open");
		root.querySelector("#mfp-player-view")?.removeAttribute("hidden");
		queueView?.classList.remove("active-mfp-view");
		queueView?.style.removeProperty("transform");
		queueView?.style.removeProperty("transition");
	};
	if (isMobile && !isMini) {
		root.__showPlayerView = showPlayerView;
		unsubs.push(() => {
			if (root.__showPlayerView === showPlayerView)
				delete root.__showPlayerView;
		});
	}
	const isQueueOpen = () => !!queueView?.classList.contains("active-mfp-view");
	if (isMobile && !isMini && view === "queue") {
		queueView?.classList.add("active-mfp-view");
		updateQueuePanel({ scrollToCurrent: true });
	}

	$("mfp-tab-queue")?.addEventListener("click", () => {
		mobileFullPlayer?.classList.add("queue-sheet-open");
		queueView?.classList.add("active-mfp-view");
		updateQueuePanel({ scrollToCurrent: true });
	});
	$("mfp-queue-play-btn")?.addEventListener("click", () => {
		togglePlayOrFallback();
	});
	$("mfp-queue-next-btn")?.addEventListener("click", () => {
		changeTrack("next");
	});

	$("mfp-queue-current")?.addEventListener("click", (event) => {
		if (event.target.closest("button")) return;
		if (queueOnly) {
			showPlayerView();
			return;
		}
		closeQueueView();
	});

	// ── Mobile player gestures ─────────────────────────────────
	if (isMobile && !isMini) {
		const mobilePlayer = root.querySelector(".mobile-full-player");
		const playerView = root.querySelector("#mfp-player-view");
		const artwork = root.querySelector(".mfp-artwork");
		const queueHeaders = root.querySelectorAll(
			"#mfp-queue-current, .mfp-queue-heading",
		);
		const downBindings = [];
		const activePointerCleanups = new Set();
		const gestureTimers = new Set();
		const ignoreControlStart = (target) =>
			!!target.closest(
				"button, input, select, textarea, [role='slider'], .mfp-progress-bar, .mfp-volume-bar, .mfp-vol-bar",
			);
		const bindPointerDown = (target, handler) => {
			if (!target) return;
			target.addEventListener("pointerdown", handler);
			downBindings.push(() =>
				target.removeEventListener("pointerdown", handler),
			);
		};
		const bindPointerFlow = (target, pointerId, onMove, onEnd) => {
			const move = (event) => {
				if (event.pointerId === pointerId) onMove(event);
			};
			const end = (event) => {
				if (event.pointerId !== pointerId) return;
				cleanup();
				onEnd(event);
			};
			const cleanup = () => {
				target.removeEventListener("pointermove", move);
				target.removeEventListener("pointerup", end);
				target.removeEventListener("pointercancel", cancel);
				activePointerCleanups.delete(cleanup);
			};
			const cancel = (event) => end(event);
			target.addEventListener("pointermove", move);
			target.addEventListener("pointerup", end);
			target.addEventListener("pointercancel", cancel);
			activePointerCleanups.add(cleanup);
		};
		const scheduleGestureTimer = (callback, delay) => {
			const timer = setTimeout(() => {
				gestureTimers.delete(timer);
				callback();
			}, delay);
			gestureTimers.add(timer);
		};

		const beginPlayerDismiss = (event) => {
			if (
				event.button !== 0 ||
				ignoreControlStart(event.target) ||
				event.target.closest(".mfp-artwork-wrap")
			)
				return;
			const pointerId = event.pointerId;
			const startY = event.clientY;
			let lastY = startY;
			let lastTime = performance.now();
			let distance = 0;
			let velocity = 0;
			event.preventDefault();
			event.currentTarget.setPointerCapture(pointerId);
			mobilePlayer.style.transition = "none";
			bindPointerFlow(
				event.currentTarget,
				pointerId,
				(moveEvent) => {
					const now = performance.now();
					distance = Math.max(0, moveEvent.clientY - startY);
					velocity =
						(moveEvent.clientY - lastY) / Math.max(1, now - lastTime);
					lastY = moveEvent.clientY;
					lastTime = now;
					mobilePlayer.style.transform = `translateY(${distance}px)`;
				},
				(upEvent) => {
					const elapsed = Math.max(1, performance.now() - lastTime);
					const finalDelta = upEvent.clientY - lastY;
					distance = Math.max(distance, upEvent.clientY - startY);
					if (finalDelta) velocity = finalDelta / elapsed;
					if (distance > 120 || (distance > 0 && velocity > 0.65)) {
						mobilePlayer.style.transition =
							"transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
						mobilePlayer.style.transform = "translateY(100%)";
						scheduleGestureTimer(goBack, 190);
						return;
					}
					mobilePlayer.style.transition =
						"transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
					mobilePlayer.style.transform = "translateY(0)";
					scheduleGestureTimer(() => {
						mobilePlayer.style.removeProperty("transform");
						mobilePlayer.style.removeProperty("transition");
					}, 200);
				},
			);
		};
		if (playerView) {
			playerView.style.touchAction = "none";
			bindPointerDown(playerView, beginPlayerDismiss);
		}

		if (artwork) {
			artwork.style.touchAction = "pan-y";
			bindPointerDown(artwork, (event) => {
				if (event.button !== 0 || ignoreControlStart(event.target)) return;
				const pointerId = event.pointerId;
				const startX = event.clientX;
				const startY = event.clientY;
				let axis = null;
				let distance = 0;
				event.currentTarget.setPointerCapture(pointerId);
				bindPointerFlow(
					event.currentTarget,
					pointerId,
					(moveEvent) => {
						const dx = moveEvent.clientX - startX;
						const dy = moveEvent.clientY - startY;
						if (!axis && Math.hypot(dx, dy) >= 8) {
							axis =
								Math.abs(dy) > Math.abs(dx) ? "vertical" : "horizontal";
						}
						if (axis !== "horizontal") return;
						distance = dx;
						artwork.style.transition = "none";
						artwork.style.transform = `translateX(${dx * 0.35}px)`;
						artwork.style.opacity = String(
							1 - Math.min(Math.abs(dx) / 500, 0.2),
						);
					},
					(upEvent) => {
						if (axis !== "horizontal") return;
						distance = upEvent.clientX - startX;
						const shouldChange = Math.abs(distance) >= 60;
						if (shouldChange) {
							const direction = distance < 0 ? "next" : "prev";
							artwork.style.transition =
								"transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease";
							artwork.style.transform = `translateX(${direction === "next" ? "-" : ""}45vw)`;
							artwork.style.opacity = "0.65";
							scheduleGestureTimer(() => {
								artwork.style.removeProperty("transform");
								artwork.style.removeProperty("opacity");
								artwork.style.removeProperty("transition");
								changeTrack(direction);
							}, 180);
							return;
						}
						artwork.style.transition =
							"transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease";
						artwork.style.transform = "translateX(0)";
						artwork.style.opacity = "1";
						scheduleGestureTimer(() => {
							artwork.style.removeProperty("transform");
							artwork.style.removeProperty("opacity");
							artwork.style.removeProperty("transition");
						}, 200);
					},
				);
			});
		}

		const beginQueueDismiss = (event) => {
			if (event.button !== 0 || ignoreControlStart(event.target)) return;
			const target = event.currentTarget;
			const pointerId = event.pointerId;
			const startY = event.clientY;
			let lastY = startY;
			let lastTime = performance.now();
			let distance = 0;
			let velocity = 0;
			event.preventDefault();
			target.setPointerCapture(pointerId);
			queueView.style.transition = "none";
			bindPointerFlow(
				target,
				pointerId,
				(moveEvent) => {
					const now = performance.now();
					distance = Math.max(0, moveEvent.clientY - startY);
					velocity =
						(moveEvent.clientY - lastY) / Math.max(1, now - lastTime);
					lastY = moveEvent.clientY;
					lastTime = now;
					queueView.style.transform = `translateY(${distance}px)`;
				},
				(upEvent) => {
					const finalDelta = upEvent.clientY - lastY;
					distance = Math.max(distance, upEvent.clientY - startY);
					if (finalDelta)
						velocity =
							finalDelta / Math.max(1, performance.now() - lastTime);
					if (distance > 80 || (distance > 0 && velocity > 0.65)) {
						queueView.style.transition =
							"transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
						queueView.style.transform = "translateY(100%)";
						scheduleGestureTimer(() => {
							if (typeof collapse === "function") collapse();
							else closeQueueView();
						}, 190);
						return;
					}
					queueView.style.transition =
						"transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
					queueView.style.transform = "translateY(0)";
					scheduleGestureTimer(() => {
						queueView.style.removeProperty("transform");
						queueView.style.removeProperty("transition");
					}, 200);
				},
			);
		};
		queueHeaders.forEach((header) =>
			bindPointerDown(header, beginQueueDismiss),
		);

		unsubs.push(() => {
			downBindings.forEach((remove) => remove());
			activePointerCleanups.forEach((cleanup) => cleanup());
			gestureTimers.forEach(clearTimeout);
			mobilePlayer?.style.removeProperty("transform");
			mobilePlayer?.style.removeProperty("transition");
			artwork?.style.removeProperty("transform");
			artwork?.style.removeProperty("opacity");
			artwork?.style.removeProperty("transition");
			queueView?.style.removeProperty("transform");
			queueView?.style.removeProperty("transition");
		});
	}

	// ── Desktop player gestures ────────────────────────────────
	if (!isMobile && !isMini) {
		const desktopPlayer = root.querySelector(".desktop-full-player");
		const main = root.querySelector(".dfp-main");
		const artwork = root.querySelector(".dfp-artwork");
		const downBindings = [];
		const activePointerCleanups = new Set();
		const gestureTimers = new Set();
		const ignoreControlStart = (target) =>
			!!target.closest("button, input, select, textarea, [role='slider']");
		const bindPointerDown = (target, handler) => {
			if (!target) return;
			target.addEventListener("pointerdown", handler);
			downBindings.push(() =>
				target.removeEventListener("pointerdown", handler),
			);
		};
		const bindPointerFlow = (target, pointerId, onMove, onEnd) => {
			const move = (event) => {
				if (event.pointerId === pointerId) onMove(event);
			};
			const cleanup = () => {
				target.removeEventListener("pointermove", move);
				target.removeEventListener("pointerup", end);
				target.removeEventListener("pointercancel", end);
				activePointerCleanups.delete(cleanup);
			};
			const end = (event) => {
				if (event.pointerId !== pointerId) return;
				cleanup();
				onEnd(event);
			};
			target.addEventListener("pointermove", move);
			target.addEventListener("pointerup", end);
			target.addEventListener("pointercancel", end);
			activePointerCleanups.add(cleanup);
		};
		const scheduleGestureTimer = (callback, delay) => {
			const timer = setTimeout(() => {
				gestureTimers.delete(timer);
				callback();
			}, delay);
			gestureTimers.add(timer);
		};

		const beginDesktopDismiss = (event) => {
			if (
				event.button !== 0 ||
				ignoreControlStart(event.target) ||
				event.target.closest(".dfp-artwork, .dfp-queue")
			)
				return;
			const target = event.currentTarget;
			const pointerId = event.pointerId;
			const startY = event.clientY;
			let lastY = startY;
			let lastTime = performance.now();
			let distance = 0;
			let velocity = 0;
			let dragging = false;
			event.preventDefault();
			target.setPointerCapture(pointerId);
			bindPointerFlow(
				target,
				pointerId,
				(moveEvent) => {
					const now = performance.now();
					distance = Math.max(0, moveEvent.clientY - startY);
					velocity =
						(moveEvent.clientY - lastY) / Math.max(1, now - lastTime);
					lastY = moveEvent.clientY;
					lastTime = now;
					if (!dragging && distance <= 6) return;
					dragging = true;
					desktopPlayer.style.transition = "none";
					desktopPlayer.style.animation = "none";
					desktopPlayer.style.transform = `translateY(${distance}px)`;
				},
				(upEvent) => {
					if (!dragging) return;
					const finalDelta = upEvent.clientY - lastY;
					distance = Math.max(distance, upEvent.clientY - startY);
					if (finalDelta)
						velocity =
							finalDelta / Math.max(1, performance.now() - lastTime);
					desktopPlayer.style.transition =
						"transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
					if (distance > 120 || (distance > 20 && velocity > 0.65)) {
						desktopPlayer.style.transform = "translateY(100%)";
						scheduleGestureTimer(goBack, 190);
					} else {
						desktopPlayer.style.transform = "translateY(0)";
						scheduleGestureTimer(() => {
							desktopPlayer.style.removeProperty("transform");
							desktopPlayer.style.removeProperty("transition");
						}, 200);
					}
				},
			);
		};
		if (main) {
			main.style.touchAction = "none";
			bindPointerDown(main, beginDesktopDismiss);
		}

		if (artwork) {
			artwork.style.touchAction = "pan-y";
			bindPointerDown(artwork, (event) => {
				if (event.button !== 0 || ignoreControlStart(event.target)) return;
				const target = event.currentTarget;
				const pointerId = event.pointerId;
				const startX = event.clientX;
				const startY = event.clientY;
				let axis = null;
				let distance = 0;
				target.setPointerCapture(pointerId);
				bindPointerFlow(
					target,
					pointerId,
					(moveEvent) => {
						const dx = moveEvent.clientX - startX;
						const dy = moveEvent.clientY - startY;
						if (!axis && Math.hypot(dx, dy) >= 8)
							axis =
								Math.abs(dy) > Math.abs(dx) ? "vertical" : "horizontal";
						if (axis !== "horizontal") return;
						distance = dx;
						artwork.style.transition = "none";
						artwork.style.transform = `translateX(${dx * 0.35}px)`;
						artwork.style.opacity = String(
							1 - Math.min(Math.abs(dx) / 500, 0.2),
						);
					},
					(upEvent) => {
						if (axis !== "horizontal") return;
						distance = upEvent.clientX - startX;
						const direction = distance < 0 ? "next" : "prev";
						const changed = Math.abs(distance) >= 60;
						artwork.style.transition =
							"transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease";
						artwork.style.transform = changed
							? `translateX(${direction === "next" ? "-" : ""}45vw)`
							: "translateX(0)";
						artwork.style.opacity = changed ? "0.65" : "1";
						scheduleGestureTimer(() => {
							artwork.style.removeProperty("transform");
							artwork.style.removeProperty("opacity");
							artwork.style.removeProperty("transition");
							if (changed) changeTrack(direction);
						}, 180);
					},
				);
			});
		}

		unsubs.push(() => {
			downBindings.forEach((remove) => remove());
			activePointerCleanups.forEach((cleanup) => cleanup());
			gestureTimers.forEach(clearTimeout);
			desktopPlayer?.style.removeProperty("transform");
			desktopPlayer?.style.removeProperty("transition");
			desktopPlayer?.style.removeProperty("animation");
			artwork?.style.removeProperty("transform");
			artwork?.style.removeProperty("opacity");
			artwork?.style.removeProperty("transition");
		});
	}

	// ── Keyboard shortcuts (full player only) ─────────────────
	if (!isMini) {
		const onKeyDown = (e) => {
			if (e.ctrlKey || e.metaKey || e.altKey) return;

			const t = e.target;
			if (t?.closest?.("input, textarea, select, [contenteditable='true']"))
				return;

			switch (e.code) {
				case "Space":
					// a focused button handles Space natively (via its own
					// click listener); acting here too would double-toggle
					if (t?.closest?.("button") || e.repeat) return;
					e.preventDefault();
					togglePlayOrFallback();
					break;
				case "ArrowRight":
					player().seekTo(player().progress + 5);
					break;
				case "ArrowLeft":
					player().seekTo(player().progress - 5);
					break;
				case "Escape":
					if (closeDesktopQueue()) break;
					if (isQueueOpen()) closeQueueView();
					else goBack();
					break;
			}
		};

		document.addEventListener("keydown", onKeyDown);
		unsubs.push(() => document.removeEventListener("keydown", onKeyDown));
	}

	// ── Initial sync ───────────────────────────────────────────
	// Always render from the store, even with no track, so the volume,
	// shuffle and repeat controls are correct from the first frame.
	const initialTrack = player().currentTrack;
	if (initialTrack) updateTrackInfo(initialTrack);
	renderPlayButtons();
	syncShuffleBtn();
	syncRepeatBtn();
	syncVolume();
	updateQueuePanel({ scrollToCurrent: true });
	updateProgress();

	// ── Cleanup / unmount ─────────────────────────────────────
	return () => {
		stopProgressLoop();
		queueListEl?.removeEventListener("wheel", markQueueUserScroll);
		queueListEl?.removeEventListener("touchstart", markQueueUserScroll);
		queueListEl?.removeEventListener("pointerdown", onQueuePointerDown);
		queueListEl?.removeEventListener("pointerup", onQueuePointerEnd);
		queueListEl?.removeEventListener("pointercancel", onQueuePointerEnd);
		marquees.forEach((m) => m.destroy());
		unsubs.forEach((unsub) => {
			if (typeof unsub === "function") unsub();
		});
	};
};
