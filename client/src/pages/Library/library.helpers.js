import defaultCover from "@zecco/assets/images/track-cover.png";
import { formatTrackDuration } from "@zecco/utils/format-track-duration";
import { buildCoverGridHTML } from "@zecco/helpers/cover-grid.js";
import { isTrackLiked } from "@zecco/helpers/track-like.js";

export const escapeHtml = (value = "") =>
	String(value)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");

export const initials = (value = "?") => value.trim().charAt(0).toUpperCase();

const hasImage = (img) =>
	!!(img?.url || (img?.storage?.baseUrl && img?.storage?.key));
const isFullUrl = (s) =>
	s?.type === "cloudinary" ||
	/res\.cloudinary\.com|\/upload\//.test(s?.baseUrl ?? "");

export const toCoverUrl = (img) => {
	if (typeof img === "string" && img) return img; // feeds already send a ready-made URL
	if (img?.url) return img.url;
	const s = img?.storage;
	if (isFullUrl(s)) return s.baseUrl; // already the complete URL
	if (s?.baseUrl && s?.key) return new URL(s.key, s.baseUrl).href;
	return defaultCover;
};

// One source of truth: tabs, titles, endpoints, empty text, list type
export const LIBRARY_SECTIONS = {
	liked: {
		title: "Liked Songs",
		tab: "Liked Songs",
		short: "Liked",
		icon: "bi-heart-fill",
		kind: "tracks",
		endpoint: "liked",
		empty: "No liked songs yet.",
	},
	upload: {
		title: "Your Uploads",
		tab: "Uploaded",
		short: "Uploads",
		icon: "bi-cloud-upload-fill",
		kind: "tracks",
		endpoint: "uploads",
		empty: "No uploaded tracks yet.",
	},
	playlists: {
		title: "Your Playlists",
		tab: "Playlists",
		short: "Playlists",
		icon: "bi-music-note-list",
		kind: "playlists",
		endpoint: "playlists",
		empty: "No playlists yet.",
		canCreate: true,
	},
	following: {
		title: "Artists You Follow",
		tab: "Following",
		short: "Following",
		icon: "bi-people-fill",
		kind: "artists",
		endpoint: "following",
		empty: "Not following anyone yet.",
	},
	recent: {
		title: "Recently Played",
		tab: "Recently Played",
		short: "Recent",
		icon: "bi-clock-history",
		kind: "tracks",
		endpoint: "recent",
		empty: "Nothing played yet.",
	},
};

export const renderTabs = (section, { mobile = false } = {}) => `
	<a href="/library" class="lib-filter-tab ${!section ? "active" : ""}">All</a>
	${Object.entries(LIBRARY_SECTIONS)
		.map(
			([key, s]) => `
		<a href="/library?section=${key}" class="lib-filter-tab ${section === key ? "active" : ""}">${mobile ? s.short : s.tab}</a>
	`,
		)
		.join("")}
`;

// ── Item renderers ──────────────────────────────────────
export const renderTrackRow = (track, index = 0) => `
	<div class="lib-track-row" data-track-uuid="${track?.uuid ?? ""}" data-artist-uuid="${track?.user?.uuid ?? ""}">
		<span class="lib-track-num">${index + 1}</span>
		<div class="lib-track-cover">
			<img src="${toCoverUrl(track?.cover)}" alt="" onerror="this.onerror=null;this.src='${defaultCover}'" />
		</div>
		<div class="lib-track-info">
			<div class="lib-track-title">${escapeHtml(track?.title ?? "Untitled")}</div>
			<div class="lib-track-artist">${escapeHtml(track?.artist ?? "Unknown Artist")}</div>
		</div>
		<div class="lib-track-right">
			<span class="lib-track-dur">${formatTrackDuration(track?.duration)}</span>
			<button class="lib-track-like" data-track-like aria-label="${isTrackLiked(track) ? "Unlike track" : "Like track"}" aria-pressed="${isTrackLiked(track)}" type="button"><i class="bi bi-heart${isTrackLiked(track) ? "-fill" : ""}"></i></button>
			<button class="lib-track-more" data-track-options aria-label="More options" type="button">
				<i class="bi bi-three-dots"></i>
			</button>
		</div>
	</div>
`;

const playlistCoverHtml = (p) => {
	const previewCovers = Array.isArray(p?.previewCovers) ? p.previewCovers : [];
	if (hasImage(p?.cover) && previewCovers.length === 0) {
		return buildCoverGridHTML([toCoverUrl(p.cover)]);
	}
	return buildCoverGridHTML(previewCovers.map(toCoverUrl));
};

const trackCountText = (p) => {
	const n = p?.trackCount ?? 0;
	return `${n} track${n === 1 ? "" : "s"}`;
};

export const renderPlaylistCard = (p) => `
	<div class="lib-playlist-card" data-playlist-uuid="${p?.uuid ?? ""}" data-playlist-name="${escapeHtml(p?.name ?? "Untitled Playlist")}" data-playlist-visibility="${p?.visibility ?? ""}">
		<div class="lib-playlist-cover">${playlistCoverHtml(p)}</div>
		<p class="lib-playlist-title">${escapeHtml(p?.name ?? "Untitled Playlist")}</p>
		<p class="lib-playlist-sub">${trackCountText(p)}</p>
		<button class="lib-playlist-more" data-playlist-options aria-label="More options for ${escapeHtml(p?.name ?? "playlist")}" type="button">
			<i class="bi bi-three-dots-vertical"></i>
		</button>
	</div>
`;

export const renderPlaylistItemMobile = (p) => `
	<div class="lib-playlist-item-mobile" data-playlist-uuid="${p?.uuid ?? ""}" data-playlist-name="${escapeHtml(p?.name ?? "Untitled Playlist")}" data-playlist-visibility="${p?.visibility ?? ""}">
		<div class="lib-playlist-item-cover">${playlistCoverHtml(p)}</div>
		<div class="lib-playlist-item-info">
			<div class="lib-playlist-item-title">${escapeHtml(p?.name ?? "Untitled Playlist")}</div>
			<div class="lib-playlist-item-sub">${trackCountText(p)}</div>
		</div>
		<button class="lib-playlist-more" data-playlist-options aria-label="More options for ${escapeHtml(p?.name ?? "playlist")}" type="button">
			<i class="bi bi-three-dots-vertical"></i>
		</button>
	</div>
`;

// Now takes a real USER (from followingId), not a track
export const renderArtistChip = (user) => {
	const name = user?.displayName ?? user?.username ?? "Unknown";
	return `
		<div class="lib-artist-chip" data-artist-uuid="${user?.uuid ?? ""}">
			<div class="lib-artist-avatar">
				${
					hasImage(user?.avatar)
						? `<img src="${toCoverUrl(user.avatar)}" alt="" onerror="this.style.display='none'" />`
						: initials(name)
				}
			</div>
			<div class="lib-artist-name">${escapeHtml(name)}</div>
		</div>
	`;
};

export const renderSectionItems = (def, items, mobile, startIndex = 0) => {
	switch (def.kind) {
		case "tracks":
			return items.map((t, i) => renderTrackRow(t, startIndex + i)).join("");
		case "playlists":
			return items
				.map(mobile ? renderPlaylistItemMobile : renderPlaylistCard)
				.join("");
		case "artists":
			return items.map(renderArtistChip).join("");
		default:
			return "";
	}
};

const listClass = (def, mobile) =>
	({
		tracks: mobile ? "lib-track-list-mobile" : "lib-track-list",
		playlists: mobile ? "lib-playlist-list-mobile" : "lib-playlist-grid",
		artists: "lib-artist-row lib-artist-row--wrap",
	})[def.kind];

// The mini-page body: one list container + a Load more button
export const renderSectionBody = (def, mobile) => `
	<div class="${listClass(def, mobile)}" data-lib-list></div>
	<div class="lib-load-more" data-lib-more hidden>
		<button class="lib-btn-ghost" id="lib-load-more" type="button">Load more</button>
	</div>
`;

// PlayerStore reads track.coverUrl for lock-screen artwork; library items carry a cover object
export const toPlayerTrack = (track) => ({
	...track,
	coverUrl: toCoverUrl(track?.cover),
});
