import { store } from "@zecco/store";
import CreateElement from "@zecco/utils/dom/create-element.js";
import defaultCover from "@zecco/assets/images/track-cover.png";
import { createMarquee } from "@zecco/pages/Player/marquee.js";
import "./MiniPlayer.css";

const MiniPlayer = () => {
	const player = new CreateElement("section");
	player.addClass("mini-player").setId("mini-player");

	// Added a progress bar track shell (.mini-player-progress)
	player.innerHTML = `
      <div class="mini-player-progress">
         <div class="progress-fill" id="m-progress-fill"></div>
      </div>
      <div class="mini-player-track-content">
         <div class="player-thumb">
            <figure class="player-thumb-container">
               <img src="${defaultCover}" alt="Track cover" class="player-thumb-image" id="player-thumb-image" loading="lazy" width="100" height="100"/>
            </figure>
         </div>
         <div class="mini-player-info">
            <div class="mini-player-title" id="player-title">No track selected</div>
            <div class="mini-player-artist" id="player-artist">Unknown artist</div>
         </div>
      </div>
      <button class="mini-player-ctrl" id="player-ctrl" aria-label="Play/Pause">
         <i class="bi bi-play-fill"></i>
      </button>
      <button class="mini-player-ctrl mini-player-queue" id="player-queue-btn" aria-label="Open queue">
         <i class="bi bi-list-ul"></i>
      </button>
   `;

	const el = player.getElement();
	const imgElement = el.querySelector("#player-thumb-image");
	const titleElement = el.querySelector("#player-title");
	const artistElement = el.querySelector("#player-artist");
	const ctrlIcon = el.querySelector("#player-ctrl i");
	const trackContent = el.querySelector(".mini-player-track-content");
	let openingPlayer = false;
	const titleMarquee = createMarquee(titleElement);
	const artistMarquee = createMarquee(artistElement);

	const progressBarContainer = el.querySelector(".mini-player-progress");
	const progressFill = el.querySelector("#m-progress-fill");
	let pointerStart = null;
	let trackChangeInProgress = false;
	let animationTimer = null;
	let suppressNextClick = false;
	let suppressClickTimer = null;
	el.style.touchAction = "pan-y";

	let progressAnimationId = null;

	const tickProgress = () => {
		if (!store.player.isPlaying) return;

		const duration = store.player.duration || 1;
		const progressPercent = (store.player.progress / duration) * 100;
		progressFill.style.width = `${Math.min(100, Math.max(0, progressPercent))}%`;

		progressAnimationId = requestAnimationFrame(tickProgress);
	};

	const startProgressLoop = () => {
		if (progressAnimationId) cancelAnimationFrame(progressAnimationId);
		tickProgress();
	};

	const stopProgressLoop = () => {
		if (progressAnimationId) {
			cancelAnimationFrame(progressAnimationId);
			progressAnimationId = null;
		}
	};

	const render = () => {
		const track = store.player.currentTrack;
		const isPlaying = store.player.isPlaying;
		el.classList.toggle("mini-player--empty", !track);

		if (track) {
			imgElement.src = track.coverUrl || track.cover || defaultCover;
			titleMarquee.set(track.title || track.name || "Untitled track");
			artistMarquee.set(track.artist || "Unknown artist");
		} else {
			imgElement.src = defaultCover;
			titleMarquee.set("No track selected");
			artistMarquee.set("Unknown artist");
			progressFill.style.width = "0%";
		}

		ctrlIcon.className = `bi bi-${isPlaying ? "pause-fill" : "play-fill"}`;

		if (isPlaying) {
			startProgressLoop();
		} else {
			stopProgressLoop();
			// Sync once manually for single seeks or pauses
			const duration = store.player.duration || 1;
			const progressPercent = (store.player.progress / duration) * 100;
			progressFill.style.width = `${Math.min(100, Math.max(0, progressPercent))}%`;
		}
	};

	// Skeleton shimmer tracking implementation
	const handleLoadingState = (isLoading) => {
		if (isLoading) {
			progressBarContainer.classList.add("shimmer-loading");
			progressFill.style.width = "100%"; // Show full block skeleton layout width while loading
		} else {
			progressBarContainer.classList.remove("shimmer-loading");
			progressFill.style.width = "0%";
			render();
		}
	};

	// Initial configuration boot tracking synchronization triggers
	render();
	handleLoadingState(store.player.isLoading);

	const onTrackChange = () => render();
	const onPlayStateChange = () => render();
	const onLoadingChange = (isLoading) => handleLoadingState(isLoading);
	const onSeek = () => {
		const duration = store.player.duration || 1;
		const progressPercent = (store.player.progress / duration) * 100;
		progressFill.style.width = `${Math.min(100, Math.max(0, progressPercent))}%`;
	};

	store.player.on("player_store:track_changed", onTrackChange);
	store.player.on("player_store:play_state_changed", onPlayStateChange);
	store.player.on("player_store:track_loading", onLoadingChange);
	store.player.on("player_store:seeked", onSeek);

	const openFullPlayer = (options) => {
		if (openingPlayer || !store.player.currentTrack) return;
		openingPlayer = true;
		import("@zecco/pages/Player/PlayerPage.js")
			.then(({ openPlayerOverlay }) => openPlayerOverlay(options))
			.catch((error) => console.error("[MiniPlayer] Could not open full player:", error))
			.finally(() => {
				openingPlayer = false;
			});
	};

	const onClick = (e) => {
		if (suppressNextClick) {
			suppressNextClick = false;
			clearTimeout(suppressClickTimer);
			return;
		}
		if (e.target.closest("#player-queue-btn")) {
			openFullPlayer({ view: "queue" });
			return;
		}
		if (e.target.closest(".mini-player-ctrl")) {
			store.player.togglePlay();
		} else openFullPlayer();
	};
	const onPointerDown = (e) => {
		if (e.button !== 0 || e.target.closest("button, a, input, [role='button']") || !store.player.currentTrack || trackChangeInProgress) return;
		pointerStart = { id: e.pointerId, x: e.clientX, y: e.clientY, time: performance.now(), lock: null };
		el.setPointerCapture(e.pointerId);
	};
	const onPointerMove = (e) => {
		if (!pointerStart || pointerStart.id !== e.pointerId || trackChangeInProgress) return;
		const dx = e.clientX - pointerStart.x;
		const dy = e.clientY - pointerStart.y;
		if (!pointerStart.lock && Math.hypot(dx, dy) >= 8) {
			pointerStart.lock = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
		}
		if (pointerStart.lock === "horizontal") {
			e.preventDefault();
			trackContent.style.transition = "none";
			trackContent.style.transform = `translateX(${dx}px)`;
			trackContent.style.opacity = String(Math.max(0.55, 1 - Math.abs(dx) / 260));
		}
	};
	const resetTrackContent = () => {
		trackContent.style.transition = "transform 180ms ease, opacity 180ms ease";
		trackContent.style.transform = "translateX(0)";
		trackContent.style.opacity = "1";
		animationTimer = setTimeout(() => { trackContent.style.transition = ""; animationTimer = null; }, 200);
	};
	const canChangeTrack = (direction) => {
		const queue = store.player.queue;
		const index = store.player.queueIndex;
		if (direction < 0) return index > 0 || store.player.repeatMode === "all";
		return index < queue.length - 1 || store.player.repeatMode === "all";
	};
	const changeTrack = async (direction) => {
		if (trackChangeInProgress || !canChangeTrack(direction)) return false;
		trackChangeInProgress = true;
		const width = el.clientWidth || 300;
		trackContent.style.transition = "transform 160ms ease, opacity 160ms ease";
		trackContent.style.transform = `translateX(${direction * -width}px)`;
		trackContent.style.opacity = "0.45";
		await new Promise((resolve) => setTimeout(resolve, 170));
		try {
			const trackChange = direction < 0 ? store.player.prevTrack() : store.player.nextTrack();
			trackChange.catch((error) => console.error("[MiniPlayer]", error));
			trackContent.style.transition = "none";
			trackContent.style.transform = `translateX(${direction * width}px)`;
			trackContent.style.opacity = "0.45";
			requestAnimationFrame(() => {
				trackContent.style.transition = "transform 220ms ease, opacity 220ms ease";
				trackContent.style.transform = "translateX(0)";
				trackContent.style.opacity = "1";
			});
			await new Promise((resolve) => setTimeout(resolve, 230));
		} finally {
			trackChangeInProgress = false;
			trackContent.style.transition = "";
			trackContent.style.transform = "";
			trackContent.style.opacity = "";
		}
		return true;
	};
	const onPointerUp = (e) => {
		if (!pointerStart || pointerStart.id !== e.pointerId) return;
		const dx = e.clientX - pointerStart.x;
		const dy = e.clientY - pointerStart.y;
		const duration = Math.max(1, performance.now() - pointerStart.time);
		const lock = pointerStart.lock;
		pointerStart = null;
		if (lock === "vertical" && dy < -25 && Math.abs(dy) > Math.abs(dx)) {
			suppressNextClick = true;
			clearTimeout(suppressClickTimer);
			suppressClickTimer = setTimeout(() => { suppressNextClick = false; }, 400);
			openFullPlayer();
		} else if (lock === "horizontal") {
			suppressNextClick = true;
			clearTimeout(suppressClickTimer);
			suppressClickTimer = setTimeout(() => { suppressNextClick = false; }, 400);
			const fastFlick = Math.abs(dx) >= 25 && duration < 220;
			if (Math.abs(dx) >= 60 || fastFlick) {
				changeTrack(dx < 0 ? 1 : -1).then((changed) => { if (!changed) resetTrackContent(); });
			} else resetTrackContent();
		} else if (Math.hypot(dx, dy) < 8) {
			openFullPlayer();
		} else {
			suppressNextClick = true;
			clearTimeout(suppressClickTimer);
			suppressClickTimer = setTimeout(() => { suppressNextClick = false; }, 400);
		}
	};
	const onPointerCancel = () => { pointerStart = null; resetTrackContent(); };
	el.addEventListener("click", onClick);
	el.addEventListener("pointerdown", onPointerDown);
	el.addEventListener("pointermove", onPointerMove);
	el.addEventListener("pointerup", onPointerUp);
	el.addEventListener("pointercancel", onPointerCancel);

	el.cleanup = () => {
		stopProgressLoop();
		clearTimeout(suppressClickTimer);
		clearTimeout(animationTimer);
		el.removeEventListener("click", onClick);
		el.removeEventListener("pointerdown", onPointerDown);
		el.removeEventListener("pointermove", onPointerMove);
		el.removeEventListener("pointerup", onPointerUp);
		el.removeEventListener("pointercancel", onPointerCancel);
		titleMarquee.destroy();
		artistMarquee.destroy();
		store.player.off("player_store:track_changed", onTrackChange);
		store.player.off("player_store:play_state_changed", onPlayStateChange);
		store.player.off("player_store:track_loading", onLoadingChange);
		store.player.off("player_store:seeked", onSeek);
	};

	return el;
};

export { MiniPlayer };
