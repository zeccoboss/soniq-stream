import { buildNode } from "@zecco/utils/dom/build-node.js";
import { sectionHead, trackCard, trackPager } from "./home-parts.js";

/**
 * DiscoverView — Discover tab content
 *
 * Named factories, each returns an Element via buildNode.
 * Add new sections by creating a new named function and
 * appending it in discoverView().
 *
 * Data shape:
 *   genres        [{ name, icon, colorClass }]
 *   newUploads    [{ id, title, artist, cover, genre, duration }]
 *   trending      [{ id, title, artist, cover, plays }]
 *   topTracks     [{ id, title, artist, cover, genre, duration }]
 *   activeGenre   string | "all"
 *
 * @param {Object} data
 * @param {boolean} isMobile
 * @returns {Element}
 */

// ── Search bar (fake — routes to /search) ────────────────────
const searchBar = () => `
	<div class="home-search-bar" id="home-discover-search" role="button" tabindex="0"
		aria-label="Open search">
		<i class="bi bi-search home-search-icon"></i>
		<span class="home-search-placeholder">Search songs, artists…</span>
	</div>
`;

// ── Genre chips (toggle filters) ─────────────────────────────
// Genre clicking filters newUploads + topTracks in-view.
// "All" resets. NOT a route change — home.events.js handles toggle.
const genreChips = (genres = [], activeGenre = "all") => `
	<div class="home-genre-chips" id="home-genre-chips">
		<button class="home-chip ${activeGenre === "all" ? "active" : ""}"
			data-genre="all">All</button>
		${genres
			.map(
				(g) => `
			<button class="home-chip ${activeGenre === g.name ? "active" : ""}"
				data-genre="${g.name}">${g.name}</button>
		`,
			)
			.join("")}
	</div>
`;

// ── Genre card grid (horizontal scroll) ─────────────────────
const genreCardRow = (genres = []) => `
	<div class="home-genre-scroll" id="home-genre-scroll">
		${genres
			.map(
				(g) => `
			<button class="home-genre-card ${g.colorClass ?? ""}" data-genre="${g.name}">
				<i class="bi ${g.icon ?? "bi-music-note"} home-genre-icon"></i>
				<span class="home-genre-label">${g.name}</span>
			</button>
		`,
			)
			.join("")}
	</div>
`;

// ── New upload section ──────────────────────────────────────
const newUploadsSection = (tracks = []) => {
	if (!tracks.length) return "";
	return `
		<section class="home-sec" id="home-new-upload">
			${sectionHead("New upload", "home-see-all-upload", "See all", "Fresh from the community")}
			${trackPager(tracks, { id: "home-upload-pager" })}
		</section>
	`;
};

// ── Trending section (horizontal snap scroll) ────────────────
const trendingSection = (tracks = []) => {
	if (!tracks.length) return "";
	return `
		<section class="home-sec" id="home-trending">
			${sectionHead("Trending Now", "home-see-all-trending", "See all", "Hot this week")}
			<div class="home-hscroll home-trending-rail" id="home-trending-scroll">
				${tracks.map((t) => trackCard(t, { compact: true })).join("")}
			</div>
		</section>
	`;
};

// ── Top Tracks section (vertical list) ──────────────────────
const topTracksSection = (tracks = []) => {
	if (!tracks.length) return "";
	return `
		<section class="home-sec" id="home-top-tracks">
			${sectionHead("Top Tracks", "home-see-all-top", "See all", "Most liked")}
			<div class="home-hscroll home-top-rail" id="home-top-rail">
				${tracks.map((t) => trackCard(t, { compact: true })).join("")}
			</div>
		</section>
	`;
};

// ── Empty discover state ─────────────────────────────────────
const discoverEmptyState = () => `
	<div class="home-discover-empty">
		<div class="home-discover-empty-icon">
			<i class="bi bi-music-note-beamed"></i>
		</div>
		<h3 class="home-discover-empty-title">No tracks yet</h3>
		<p class="home-discover-empty-sub">
			The platform is quiet. Be the first to upload and start the community.
		</p>
		<a href="/upload" class="home-cta-btn">
			<i class="bi bi-cloud-upload"></i> Upload a Track
		</a>
	</div>
`;

// ── Main export ──────────────────────────────────────────────
/**
 * @param {Object} data
 * @param {boolean} isMobile
 * @returns {Element}
 */
export const DiscoverView = (data = {}, isMobile = false) => {
	const {
		genres = [],
		newUploads = [],
		trending = [],
		topTracks = [],
		activeGenre = "all",
	} = data;

	const hasContent = newUploads.length || trending.length || topTracks.length;

	const html = `
		<div class="home-tab-view home-discover-view" data-tab="discover">
			<!-- ${searchBar()} -->
			${genreChips(genres, activeGenre)}

			${
				!hasContent
					? discoverEmptyState()
					: `
					<div class="home-genre-row-wrap">
						${sectionHead("Browse Genres", "home-see-all-genres")}
						${genreCardRow(genres)}
					</div>
					${trendingSection(trending)}
					${newUploadsSection(newUploads)}
					${topTracksSection(topTracks)}
				`
			}
		</div>
	`;

	return buildNode(html);
};
