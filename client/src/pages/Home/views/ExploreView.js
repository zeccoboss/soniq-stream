import { buildNode } from "@zecco/utils/dom/build-node.js";
import { coverImg, initials, sectionHead } from "./home-parts.js";
import { escapeHTML } from "@zecco/utils/escape-html.js";

/**
 * ExploreView — Explore tab content
 *
 * Data shape:
 *   genres          [{ name, icon, colorClass }]
 *   trendingArtists [{ username, username, avatar, uploadsCount }]
 *   newThisWeek     [{ id, title, artist, cover, genre }]
 *   trendingTracks  [{ id, title, artist, cover, plays }]
 *   activeFilter    "all" | "genres" | "artists" | "trending" | "new"
 */

// ── Filter chips ─────────────────────────────────────────────
const filterChips = (activeFilter = "all") => {
	const filters = [
		{ id: "all", icon: "bi-circle", label: "All" },
		{ id: "genres", icon: "bi-music-note", label: "Genres" },
		{ id: "artists", icon: "bi-person", label: "Artists" },
		{ id: "trending", icon: "bi-graph-up-arrow", label: "Trending" },
		{ id: "new", icon: "bi-grid", label: "New" },
	];
	return `
		<div class="home-filter-chips" id="home-explore-filters">
			${filters
				.map(
					(f) => `
				<button class="home-filter-chip ${activeFilter === f.uuid ? "active" : ""}"
					data-filter="${f.uuid}">
					<i class="bi ${f.icon}"></i> ${f.label}
				</button>`,
				)
				.join("")}
		</div>`;
};

// ── Genre grid ───────────────────────────────────────────────
const genreGrid = (genres = []) => {
	if (!genres.length) return "";
	return `
		<section class="home-sec home-explore-sec" id="home-explore-genres" data-section="genres">
			${sectionHead("Browse Genres", "home-explore-see-all-genres")}
			<div class="home-genre-grid">
				${genres
					.map(
						(g) => `
					<button class="home-genre-card ${escapeHTML(g.colorClass ?? "")}" data-genre="${escapeHTML(g.name)}">
						<i class="bi ${escapeHTML(g.icon ?? "bi-music-note")} home-genre-icon"></i>
						<span class="home-genre-label">${escapeHTML(g.name)}</span>
					</button>`,
					)
					.join("")}
			</div>
		</section>`;
};

// ── Trending artists row ─────────────────────────────────────
const trendingArtistsSection = (artists = []) => {
	if (!artists.length) return "";
	return `
		<section class="home-sec home-explore-sec" id="home-explore-artists" data-section="artists">
			${sectionHead("Trending Artists", "home-explore-see-all-artists")}
			<div class="home-artist-scroll">
				${artists
					.map((a) => {
						const uploadsCount = Number(a.uploadsCount ?? 0);
						return `
					<div class="home-artist-card" data-username="${escapeHTML(a.username ?? "")}" data-uuid="${escapeHTML(a.uuid ?? "")}">
						<div class="home-artist-avatar">
							<img src="${escapeHTML(a.avatar || "/src/assets/images/default-profile.png")}"
								alt="${escapeHTML(a.username)}" class="home-artist-img" loading="lazy"
								onerror="this.style.display='none';this.nextElementSibling.style.display='grid'" />
							<div class="home-artist-fallback">${escapeHTML(initials(a.username))}</div>
						</div>
						<span class="home-artist-name">${escapeHTML(a.username)}</span>
						<span class="home-artist-meta">${escapeHTML(uploadsCount)} track${uploadsCount !== 1 ? "s" : ""}</span>
					</div>`;
					})
					.join("")}
			</div>
		</section>`;
};

// ── Trending tracks (horizontal scroll) ─────────────────────
const trendingTracksSection = (tracks = []) => {
	if (!tracks.length) return "";
	return `
		<section class="home-sec home-explore-sec" id="home-explore-trending" data-section="trending">
			${sectionHead("Trending", "home-explore-see-all-trending")}
			<div class="home-hscroll">
				${tracks
					.map(
						(t) => `
					<div class="home-track-card" data-uuid="${escapeHTML(t.uuid ?? "")}">
						<div class="home-track-card-cover">
							${coverImg(t.cover, t.title)}
							<button class="home-card-play" aria-label="Play ${escapeHTML(t.title)}">
								<i class="bi bi-play-fill"></i>
							</button>
						</div>
						<span class="home-card-title">${escapeHTML(t.title)}</span>
						<span class="home-card-artist">${escapeHTML(t.artist)}</span>
						${t.plays != null ? `<span class="home-card-plays"><i class="bi bi-play"></i> ${escapeHTML(Number(t.plays).toLocaleString())}</span>` : ""}
					</div>`,
					)
					.join("")}
			</div>
		</section>`;
};

// ── New this week (horizontal scroll) ───────────────────────
const newThisWeekSection = (tracks = []) => {
	if (!tracks.length) return "";
	return `
		<section class="home-sec home-explore-sec" id="home-explore-new" data-section="new">
			${sectionHead("New This Week", "home-explore-see-all-new")}
			<div class="home-hscroll">
				${tracks
					.map(
						(t) => `
					<div class="home-track-card" data-uuid="${escapeHTML(t.uuid ?? "")}">
						<div class="home-track-card-cover">
							${coverImg(t.cover, t.title)}
							<button class="home-card-play" aria-label="Play ${escapeHTML(t.title)}">
								<i class="bi bi-play-fill"></i>
							</button>
						</div>
						<span class="home-card-title">${escapeHTML(t.title)}</span>
						<span class="home-card-artist">${escapeHTML(t.artist)}</span>
					</div>`,
					)
					.join("")}
			</div>
		</section>`;
};

// ── Empty state ──────────────────────────────────────────────
const exploreEmptyState = () =>
	`<div class="home-discover-empty">
		<div class="home-discover-empty-icon"><i class="bi bi-compass"></i></div>
		<h3 class="home-discover-empty-title">Nothing to explore yet</h3>
		<p class="home-discover-empty-sub">Content will appear here as artists upload. Check back soon.</p>
	</div>`;

// ── Main export ──────────────────────────────────────────────
export const ExploreView = (data = {}, isMobile = false) => {
	const {
		genres = [],
		trendingArtists = [],
		newThisWeek = [],
		trendingTracks = [],
		activeFilter = "all",
	} = data;

	const hasContent =
		genres.length ||
		trendingArtists.length ||
		newThisWeek.length ||
		trendingTracks.length;

	return buildNode(`
		<div class="home-tab-view home-explore-view" data-tab="explore">
			${filterChips(activeFilter)}
			${
				!hasContent
					? exploreEmptyState()
					: `${genreGrid(genres)}
				   ${trendingTracksSection(trendingTracks)}
				   ${trendingArtistsSection(trendingArtists)}
				   ${newThisWeekSection(newThisWeek)}`
			}
		</div>
	`);
};
