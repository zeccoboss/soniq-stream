import CreateElement from "@zecco/utils/dom/create-element";
import { footerMobileEvents } from "./FooterMobile.events.js";

const FooterMobile = () => {
	const footer = new CreateElement("footer");

	footer.addClass("footer").setId("mob-footer").innerHTML = `
		<nav class="mob-footer-nav">
			<ul class="mob-footer-list">
				<span class="mob-nav-pill" aria-hidden="true"></span>

				<li class="mob-nav-item">
					<a href="/" id="home-nav-link" data-nav-link="/" class="mob-nav-link active-nav">
						<i class="bi bi-house-fill mob-nav-icon"></i>
						<span class="mob-nav-label">Home</span>
					</a>
				</li>
				<li class="mob-nav-item">
					<a href="/search" id="search-nav-link" data-nav-link="/search" class="mob-nav-link">
						<i class="bi bi-search mob-nav-icon"></i>
						<span class="mob-nav-label">Search</span>
					</a>
				</li>
				<li class="mob-nav-item">
					<a href="/library" id="lib-nav-link" data-nav-link="/library" class="mob-nav-link">
						<i class="bi bi-collection mob-nav-icon"></i>
						<span class="mob-nav-label">Library</span>
					</a>
				</li>
				<li class="mob-nav-item">
					<button id="mob-new-btn" class="mob-nav-link" type="button" aria-label="Create or upload">
						<i class="bi bi-plus-lg mob-nav-icon"></i>
						<span class="mob-nav-label">Create</span>
					</button>
				</li>
			</ul>
		</nav>
	`;

	const footerElement = footer.getElement();
	requestAnimationFrame(() => footerMobileEvents(footerElement));
	return footerElement;
};

export default FooterMobile;
