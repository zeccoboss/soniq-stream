import { buildNode } from "@zecco/utils/dom/build-node";
import CreateElement from "@zecco/utils/dom/create-element";
import defaultCover from "@zecco/assets/images/track-cover.png";
import "./DesktopFullPlayer.css";

const DesktopFullPlayer = () => {
	const page = new CreateElement("section");
	page.addClass("desktop-full-player", "app-page").setId("full-player");
	page.append(buildNode(`
		<div class="dfp-ambient" aria-hidden="true">
			<div class="dfp-ambient-layer is-active" id="dfp-ambient-a"></div>
			<div class="dfp-ambient-layer" id="dfp-ambient-b"></div>
		</div>
		<main class="dfp-main">
			<button class="dfp-back-btn" id="dfp-back-btn" aria-label="Collapse player"><i class="bi bi-chevron-down"></i></button>
			<div class="dfp-artwork-area">
				<div class="dfp-artwork" id="dfp-artwork">
					<img src="${defaultCover}" alt="Track artwork" class="dfp-artwork-img" id="dfp-artwork-img" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'" />
					<div class="dfp-artwork-fallback" id="dfp-artwork-fallback"><i class="bi bi-music-note-beamed"></i></div>
				</div>
			</div>
			<section class="dfp-queue" id="dfp-queue" aria-label="Queue">
				<header class="dfp-queue-header">
					<div class="dfp-queue-source">Playing from <span id="dfp-queue-source">Your queue</span></div>
				</header>
				<div class="dfp-now-playing is-current" data-index="0" data-uuid="">
					<div class="dfp-qi-cover">
						<img id="dfp-queue-now-img" src="${defaultCover}" alt="" />
						<div class="dfp-eq" aria-hidden="true"><div class="dfp-eq-bar"></div><div class="dfp-eq-bar"></div><div class="dfp-eq-bar"></div></div>
					</div>
					<div class="dfp-qi-info">
						<div class="dfp-qi-title" id="dfp-queue-now-title">—</div>
						<div class="dfp-qi-artist" id="dfp-queue-now-artist">—</div>
					</div>
					<span class="dfp-qi-dur" id="dfp-queue-now-duration">--:--</span>
					<button class="dfp-qi-more" aria-label="More actions for current track"><i class="bi bi-three-dots"></i></button>
				</div>
				<div class="dfp-queue-heading"><h2>Up next</h2><span id="dfp-queue-count">0 tracks</span></div>
				<div class="dfp-queue-list" id="dfp-queue-list">
					<div class="dfp-queue-empty" id="dfp-queue-empty"><i class="bi bi-music-note-list"></i><span>Nothing up next</span></div>
				</div>
			</section>
		</main>
	`));
	return page.getElement();
};

export { DesktopFullPlayer };
