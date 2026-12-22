import { buildNode } from "@zecco/utils/dom/build-node.js";
import { sectionHead, trackCard, trackPager } from "./home-parts.js";

/**
 * ForYouView — For You tab content
 *
 * Three modes:
 *   1. Not logged in  → authGate() + popularRightNowSection()
 *   2. No history yet → emptyBanner() + tasteSetupSection() + popularRightNowSection()
 *   3. Has data       → recentPlaysSection() + likedSection() + genreRecsSection() + popularRightNowSection()
 *
 * Data shape:
 *   isLoggedIn      boolean
 *   hasEnoughData   boolean
 *   recentPlays     [{ uuid, title, artist, cover, genre }]
 *   liked           [{ uuid, title, artist, cover, genre }]
 *   genreRecs       [{ uuid, title, artist, cover, genre }]
 *   popularRightNow [{ uuid, title, artist, cover, genre, duration }]
 *   topGenre        string | null
 */

// ── Auth gate ─────────────────────────────────────────────────
const authGate = () =>
	`<div class="home-foryou-auth-gate">
		<div class="home-foryou-auth-icon">
			<i class="bi bi-person-circle"></i>
		</div>
		<h3 class="home-foryou-auth-title">Your personal space</h3>
		<p class="home-foryou-auth-sub">
			Log in to see your recent plays, liked tracks, and personalised recommendations.
		</p>
		<div class="home-foryou-auth-btns">
			<a href="/auth/login" class="home-cta-btn">
				<i class="bi bi-box-arrow-in-right"></i> Login
			</a>
			<a href="/auth/register" class="home-cta-ghost-btn">Sign up</a>
		</div>
	</div>`;

// ── Empty banner ──────────────────────────────────────────────
// Shown when logged in but no history yet
const emptyBanner = (showBrowse = true) =>
	`<div class="home-foryou-empty-banner" id="home-foryou-empty-banner">
		<div class="home-foryou-empty-icon">
			<i class="bi bi-headphones"></i>
		</div>
		<div class="home-foryou-empty-body">
			<h3 class="home-foryou-empty-title">Nothing here yet</h3>
			<p class="home-foryou-empty-sub">
				Start listening and your recent plays will show up here automatically.
			</p>
			${showBrowse ? `<a href="/?tab=discover" class="home-cta-btn" data-replace>
				<i class="bi bi-compass"></i> Browse Discover
			</a>` : ""}
		</div>
	</div>`;

// ── Taste setup section ───────────────────────────────────────
const tasteSetupSection = () =>
	`<section class="home-sec" id="home-foryou-setup">
		${sectionHead("Set Up Your Taste")}
		<div class="home-taste-chips" id="home-taste-chips">
			<button class="home-taste-chip" data-action="pick-genres">
				<i class="bi bi-music-note-list"></i> Pick your genres
			</button>
		</div>
	</section>`;

// ── Recent plays ──────────────────────────────────────────────
const recentPlaysSection = (tracks = []) => {
	if (!tracks.length) return "";
	return `
		<section class="home-sec" id="home-recent-plays">
			${sectionHead("Recently Played", "home-see-all-recent")}
			<div class="home-hscroll home-top-rail">${tracks.map((t) => trackCard(t, { compact: true })).join("")}</div>
		</section>`;
};

// ── Liked tracks ──────────────────────────────────────────────
const likedSection = (tracks = []) => {
	if (!tracks.length) return "";
	return `
		<section class="home-sec" id="home-liked-section">
			${sectionHead("Liked Tracks", "home-see-all-liked")}
			<div class="home-hscroll home-top-rail">${tracks.map((t) => trackCard(t, { compact: true })).join("")}</div>
		</section>`;
};

// ── Genre recommendations ─────────────────────────────────────
const genreRecsSection = (tracks = [], topGenre = null) => {
	if (!tracks.length || !topGenre) return "";
	return `
		<section class="home-sec" id="home-genre-recs">
			${sectionHead(`More ${topGenre}`, "home-see-all-genre-recs")}
			<div class="home-hscroll home-top-rail">${tracks.map((t) => trackCard(t, { compact: true })).join("")}</div>
		</section>`;
};

// ── Popular right now (always shown as fallback) ──────────────
const popularRightNowSection = (tracks = []) => {
	if (!tracks.length) return "";
	return `
		<section class="home-sec" id="home-popular-now">
			${sectionHead("Popular Right Now", "home-see-all-popular", "See all", "Trending on SoniqStream")}
			${trackPager(tracks, { id: "home-popular-pager" })}
		</section>`;
};

// ── Main export ───────────────────────────────────────────────
export const ForYouView = (data = {}, isMobile = false) => {
	const {
		isLoggedIn = false,
		hasEnoughData = false,
		recentPlays = [],
		liked = [],
		genreRecs = [],
		popularRightNow = [],
		topGenre = null,
		needsGenres = false,
	} = data;

	if (!isLoggedIn) {
		return buildNode(`
			<div class="home-tab-view home-foryou-view" data-tab="foryou">
				${authGate()}
				${popularRightNowSection(popularRightNow)}
			</div>`);
	}

	if (needsGenres) {
		return buildNode(`
			<div class="home-tab-view home-foryou-view" data-tab="foryou">
				${emptyBanner(false)}
				${tasteSetupSection()}
				${popularRightNowSection(popularRightNow)}
			</div>`);
	}

	if (!hasEnoughData) {
		return buildNode(`
			<div class="home-tab-view home-foryou-view" data-tab="foryou">
				${emptyBanner()}
				${tasteSetupSection()}
				${popularRightNowSection(popularRightNow)}
			</div>`);
	}

	return buildNode(`
		<div class="home-tab-view home-foryou-view" data-tab="foryou">
			${recentPlaysSection(recentPlays)}
			${likedSection(liked)}
			${genreRecsSection(genreRecs, topGenre)}
			${popularRightNowSection(popularRightNow)}
		</div>`);
};
