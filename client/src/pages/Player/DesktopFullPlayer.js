import { buildNode } from "@zecco/utils/dom/build-node";
import CreateElement from "@zecco/utils/dom/create-element";
import defaultCover from "@zecco/assets/images/track-cover.png";
import "./DesktopFullPlayer.css";

const DesktopFullPlayer = () => {
	const page = new CreateElement("section");
	page.addClass("desktop-full-player", "app-page").setId("full-player");
	page.append(buildNode(`
		<div class="dfp-main">
			<button class="dfp-back-btn" id="dfp-back-btn" aria-label="Collapse player"><i class="bi bi-chevron-down"></i></button>
			<div class="dfp-artwork" id="dfp-artwork">
				<img src="${defaultCover}" alt="Track artwork" class="dfp-artwork-img" id="dfp-artwork-img" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'" />
				<div class="dfp-artwork-fallback" id="dfp-artwork-fallback"><i class="bi bi-music-note-beamed"></i></div>
			</div>
		</div>
		<div class="dfp-queue" id="dfp-queue">
			<div class="dfp-queue-list" id="dfp-queue-list">
				<div class="dfp-queue-empty" id="dfp-queue-empty"><i class="bi bi-music-note-list"></i><span>Nothing up next</span></div>
			</div>
		</div>
	`));
	return page.getElement();
};

export { DesktopFullPlayer };
