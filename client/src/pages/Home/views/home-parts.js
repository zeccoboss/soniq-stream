// Shared Home view building blocks.
import { isTrackLiked } from "@zecco/helpers/track-like.js";
import { escapeHTML } from "@zecco/utils/escape-html.js";
export const initials = (str = "?") => str?.trim().charAt(0).toUpperCase();

export const coverImg = (src, alt, cls = "") =>
	`<img
		src="${escapeHTML(src || "/src/assets/images/track-cover.png")}"
		alt="${escapeHTML(alt)}"
		class="home-cover-img ${escapeHTML(cls)}"
		loading="lazy"
		onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"
	/>
	<div class="home-cover-fallback">${escapeHTML(initials(alt))}</div>`;

export const sectionHead = (title, actionId = "", actionLabel = "See all", subtitle = "") =>
	`<div class="home-sec-head">
		<div><h2 class="home-sec-title">${escapeHTML(title)}</h2>${subtitle ? `<div class="home-sec-sub">${escapeHTML(subtitle)}</div>` : ""}</div>
		${
			actionId
				? `<button class="home-sec-action" id="${escapeHTML(actionId)}">
					${escapeHTML(actionLabel)} <i class="bi bi-arrow-right"></i>
				</button>`
				: ""
		}
	</div>`;

export const trackRow = (track, index = 0) => `
	<div class="home-track-row" data-uuid="${escapeHTML(track.uuid ?? "")}" data-index="${index}">
		<div class="home-track-cover">
			${coverImg(track.cover, track.title)}
		</div>
		<div class="home-track-meta">
			<span class="home-track-title">${escapeHTML(track.title)}</span>
			<span class="home-track-artist">${escapeHTML(track.artist)}</span>
		</div>
		<button class="home-track-like ${isTrackLiked(track) ? "is-liked" : ""}" data-track-like aria-label="${isTrackLiked(track) ? "Unlike track" : "Like track"}" aria-pressed="${isTrackLiked(track)}"><i class="bi ${isTrackLiked(track) ? "bi-heart-fill" : "bi-heart"}"></i></button>
		<button class="home-row-more" data-track-more data-uuid="${escapeHTML(track.uuid ?? "")}" aria-label="More options"><i class="bi bi-three-dots"></i></button>
	</div>
`;

export const trackPager = (tracks = [], { id }) => {
	const pages = [];
	for (let start = 0; start < tracks.length; start += 5) {
		pages.push(`
			<div class="home-pager-page${start + 5 >= tracks.length ? " home-pager-page--last" : ""}">
				${tracks.slice(start, start + 5).map((t, rowIndex) => trackRow(t, start + rowIndex)).join("")}
			</div>
		`);
	}

	return `
		<div class="home-pager" id="${escapeHTML(id)}">
			<div class="home-pager-track">${pages.join("")}</div>
		</div>
	`;
};

export const trackCard = (track, { compact = false } = {}) => `
	<div class="home-track-card ${compact ? "home-track-card--compact" : ""}" data-uuid="${escapeHTML(track.uuid ?? "")}">
		<div class="home-track-card-cover">
			${coverImg(track.cover, track.title)}
			<button class="home-card-like ${isTrackLiked(track) ? "is-liked" : ""}" data-track-like aria-label="${isTrackLiked(track) ? "Unlike track" : "Like track"}" aria-pressed="${isTrackLiked(track)}"><i class="bi ${isTrackLiked(track) ? "bi-heart-fill" : "bi-heart"}"></i></button>
		</div>
		<span class="home-card-title">${escapeHTML(track.title)}</span>
		<span class="home-card-artist">${escapeHTML(track.artist)}</span>
	</div>
`;
