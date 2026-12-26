import { buildNode } from "@zecco/utils/dom/build-node";
import CreateElement from "@zecco/utils/dom/create-element";
import defaultCover from "@zecco/assets/images/track-cover.png";
import "./MobileFullPlayer.css";

const MobileFullPlayer = () => {
	const page = new CreateElement("section");
	page.addClass("mobile-full-player", "app-page").setId("full-player");

	// ── Private view factories ───────────────────────────────────────────────

	// VIEW 1 — Now playing (default)
	const playerView = () =>
		buildNode(`
			<div class="mfp-view active-mfp-view" id="mfp-player-view" data-view="player">

				<!-- Ambient background — tinted by track colour via JS -->
				<div class="mfp-bg" id="mfp-bg"></div>

				<div class="mfp-gesture-handle-area" aria-hidden="true" style="height:24px;flex:0 0 24px;display:grid;place-items:center;touch-action:none">
					<span style="width:36px;height:4px;border-radius:999px;background:var(--text-3)"></span>
				</div>

				<!-- Top bar -->
				<div class="mfp-topbar">
					<button class="mfp-icon-btn" id="mfp-collapse-btn" aria-label="Collapse player">
						<i class="bi bi-chevron-down"></i>
					</button>
					<span class="mfp-label">Now Playing</span>
					<button class="mfp-icon-btn" id="mfp-more-btn" aria-label="More options">
						<i class="bi bi-three-dots"></i>
					</button>
				</div>

				<!-- Artwork -->
				<div class="mfp-artwork-wrap">
					<div class="mfp-artwork" id="mfp-artwork">
						<img
							src="${defaultCover}"
							alt="Track artwork"
							class="mfp-artwork-img"
							id="mfp-artwork-img"
							onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"
						/>
						<div class="mfp-artwork-fallback" id="mfp-artwork-fallback">
							<i class="bi bi-music-note-beamed"></i>
						</div>
					</div>
				</div>

				<!-- Track info + like -->
				<div class="mfp-track-info">
					<div class="mfp-track-text">
						<div class="mfp-track-title" id="mfp-track-title">Midnight Drive</div>
						<div class="mfp-track-artist" id="mfp-track-artist">Artist Name · Afrobeats</div>
					</div>
					<button class="mfp-like-btn" id="mfp-like-btn" data-track-like aria-label="Like track">
						<i class="bi bi-heart" id="mfp-like-icon"></i>
					</button>
				</div>

				<!-- Progress bar -->
				<div class="mfp-progress-wrap">
					<div class="mfp-progress-bar" id="mfp-progress-bar" role="slider" aria-label="Track progress">
						<div class="mfp-progress-fill" id="mfp-progress-fill"></div>
					</div>
					<div class="mfp-progress-times">
						<span class="mfp-time" id="mfp-time-current">0:00</span>
						<span class="mfp-time" id="mfp-time-total">0:00</span>
					</div>
				</div>

				<!-- Playback controls -->
				<div class="mfp-controls">
					<div class="mfp-ctrl-side">
						<button class="mfp-ctrl" id="mfp-shuffle-btn" aria-label="Shuffle">
							<i class="bi bi-shuffle"></i>
						</button>
						<button class="mfp-ctrl" id="mfp-prev-btn" aria-label="Previous">
							<i class="bi bi-skip-start-fill"></i>
						</button>
					</div>
					<button class="mfp-ctrl-play" id="mfp-play-btn" aria-label="Play/Pause">
						<i class="bi bi-play-fill" id="mfp-play-icon"></i>
					</button>
					<div class="mfp-ctrl-side">
						<button class="mfp-ctrl" id="mfp-next-btn" aria-label="Next">
							<i class="bi bi-skip-end-fill"></i>
						</button>
						<button class="mfp-ctrl" id="mfp-repeat-btn" aria-label="Repeat">
							<i class="bi bi-repeat"></i>
						</button>
					</div>
				</div>

				<div class="mfp-tabs" role="tablist" aria-label="Player panels">
					<button class="mfp-tab active" id="mfp-tab-queue" role="tab" aria-selected="true">Up next</button>
				</div>

			</div>
		`);

	// VIEW 2 — Queue panel
	const queueView = () =>
		buildNode(`
			<div class="mfp-view" id="mfp-queue-view" data-view="queue">

				<div class="mfp-queue-current" id="mfp-queue-current">
					<div class="mfp-qi-cover mfp-queue-current-cover" id="mfp-queue-now-cover"><img src="${defaultCover}" alt="" id="mfp-queue-now-img" onerror="this.style.display='none'" /></div>
					<div class="mfp-qt-info"><div class="mfp-qt-title" id="mfp-queue-now-title">Midnight Drive</div><div class="mfp-qt-artist" id="mfp-queue-now-artist">Artist Name</div></div>
					<button class="mfp-queue-control" id="mfp-queue-play-btn" aria-label="Play or pause"><i class="bi bi-play-fill"></i></button>
					<button class="mfp-queue-control" id="mfp-queue-next-btn" aria-label="Next track"><i class="bi bi-skip-end-fill"></i></button>
				</div>

				<!-- Up next list — filled by render util -->
				<p class="mfp-queue-source">Playing from <span id="mfp-queue-source">Your queue</span></p>
				<div class="mfp-queue-heading"><h2>Up next</h2><span id="mfp-queue-count">0 tracks</span></div>
				<div class="mfp-queue-list" id="mfp-queue-list">
					<!-- queue items injected by audio-service / render util -->
					<div class="mfp-queue-empty" id="mfp-queue-empty">
						<i class="bi bi-music-note-list"></i>
						<span>Nothing up next</span>
					</div>
				</div>

			</div>
		`);

	// ── Assemble ─────────────────────────────────────────────────────────────
	page.append(playerView(), queueView());

	return page.getElement();
};

export { MobileFullPlayer };
