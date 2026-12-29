import CreateElement from "@zecco/utils/dom/create-element";
import { buildNode } from "@zecco/utils/dom/build-node.js";
import {
	formatTrackCount,
	isOwnerOfPlaylist,
	hasSavedPlaylist,
	getPlaylistImageUrl,
	getPlaylistTrackTitle,
	getPlaylistTrackArtist,
	getPlaylistCoverImages,
	getPlaylistDuration,
} from "./playlist.helpers.js";
import "./Playlist.styles.css";
import { isTrackLiked } from "@zecco/helpers/track-like.js";
import { buildCoverGridHTML } from "@zecco/helpers/cover-grid.js";
import { escapeHTML } from "@zecco/utils/escape-html.js";

/**
 * PlaylistMobile — same states/logic as Desktop, single-column stack.
 * @async
 */
export const PlaylistMobile = async ({ state, playlist, ctx }) => {
	const root = new CreateElement("section");
	root
		.addClass("playlist-section-mobile", "main-sections")
		.setId("playlist-section-mobile");

	const trackRow = (t, i) => `
		<div class="playlist-track-row" data-playlist-track-index="${i}" data-playlist-track-uuid="${escapeHTML(t.uuid)}">
			<span class="playlist-track-num">${i + 1}</span>
			<div class="playlist-track-cover">
			<img src="${escapeHTML(getPlaylistImageUrl(t.cover))}" alt="" onerror="this.style.display='none'" />
				<i class="bi bi-music-note-beamed"></i>
			</div>
			<div class="playlist-track-info">
				<p class="playlist-track-title">${escapeHTML(getPlaylistTrackTitle(t))}</p>
				<p class="playlist-track-artist">${escapeHTML(getPlaylistTrackArtist(t))}</p>
			</div>
			<button class="playlist-track-like" data-track-like type="button" aria-label="${isTrackLiked(t) ? "Unlike track" : "Like track"}" aria-pressed="${isTrackLiked(t)}"><i class="bi bi-heart${isTrackLiked(t) ? "-fill" : ""}"></i></button>
			<button class="playlist-track-more" data-playlist-track-options type="button" aria-label="More options for ${escapeHTML(getPlaylistTrackTitle(t))}">
				<i class="bi bi-three-dots"></i>
			</button>
		</div>
	`;

	const contentState = () => {
		const own = isOwnerOfPlaylist(playlist);
		const saved = hasSavedPlaylist(playlist);
		const tracks = playlist.trackIds ?? [];
		const ambientCover = getPlaylistCoverImages(playlist)[0] ?? "";
		const ambientStyle = ambientCover
			? `style="--playlist-ambient-image: url(&quot;${escapeHTML(ambientCover)}&quot;)"`
			: "";
		const playlistCoverHTML = buildCoverGridHTML(
			getPlaylistCoverImages(playlist).map(escapeHTML),
		).replace('class="cover-grid', 'class="playlist-cover-lg cover-grid');

		return buildNode(`
			<section class="playlist-mob-sub" id="playlist-mob-content" data-content="content">
				<div class="playlist-mob-scroll" data-scroll-container>

					<a href="#" class="playlist-back-btn" data-back data-fallback="/">
						<i class="bi bi-arrow-left"></i> Back
					</a>

					<div class="playlist-mob-hero" ${ambientStyle}>
						<div class="playlist-ambient" aria-hidden="true"></div>
						${playlistCoverHTML}
						<div class="playlist-eyebrow-row">
							<span class="playlist-kind-label">PLAYLIST</span>
							<span class="playlist-visibility-badge">
								<i class="bi ${playlist.visibility === "private" ? "bi-lock-fill" : "bi-globe2"}"></i>
								${playlist.visibility === "private" ? "Private" : "Public"}
							</span>
						</div>
						<h1 class="playlist-name">${escapeHTML(playlist.name)}</h1>
						${playlist.description ? `<p class="playlist-description">${escapeHTML(playlist.description)}</p>` : ""}
						<div class="playlist-meta-row" data-playlist-creator>
							<img src="${escapeHTML(getPlaylistImageUrl(playlist.user?.avatar))}" alt=""
								class="playlist-creator-avatar" onerror="this.style.visibility='hidden'" />
							<span class="playlist-creator-name">@${escapeHTML(playlist.user?.username ?? "unknown")}</span>
							<span class="playlist-meta-dot"></span>
							<span class="playlist-track-count">${formatTrackCount(tracks.length)}</span>
							<span class="playlist-meta-dot"></span>
							<span class="playlist-track-count">${getPlaylistDuration(tracks)}</span>
						</div>
					</div>

					<div class="playlist-action-bar playlist-action-bar--mobile">
						<button class="playlist-play-btn" data-playlist-play type="button" aria-label="Play playlist" ${tracks.length ? "" : "disabled"}>
							<i class="bi bi-play-fill"></i>
						</button>
						<button class="playlist-action-btn" data-playlist-shuffle type="button" aria-label="Shuffle playlist" ${tracks.length ? "" : "disabled"}>
							<i class="bi bi-shuffle"></i><span>Shuffle</span>
						</button>
						<button class="playlist-action-btn" data-playlist-share type="button" aria-label="Share playlist">
							<i class="bi bi-share"></i><span>Share</span>
						</button>
						${own
							? `<button class="playlist-action-btn playlist-action-btn--edit" data-playlist-edit type="button"><i class="bi bi-pencil"></i><span>Edit</span></button>`
							: `<button class="playlist-action-btn ${saved ? "playlist-action-btn--saved" : ""}" data-playlist-save-btn type="button"><i class="bi ${saved ? "bi-bookmark-check-fill" : "bi-bookmark-plus"}"></i><span>${saved ? "Saved" : "Save"}</span></button>`}
						<button class="playlist-action-btn playlist-action-btn--more" data-playlist-more type="button" aria-label="More options"><i class="bi bi-three-dots"></i></button>
					</div>

					<div class="playlist-track-list">
						${
							tracks.length
								? tracks.map(trackRow).join("")
								: `<p class="playlist-empty-text">This playlist has no tracks yet.</p>`
						}
					</div>
				</div>
			</section>
		`);
	};

	const notFoundState = () =>
		buildNode(`
			<section class="playlist-mob-sub playlist-mob-sub--centered" id="playlist-mob-not-found" data-content="notFound">
				<div class="playlist-empty-icon"><i class="bi bi-collection-play"></i></div>
				<h3 class="playlist-empty-title">Playlist not found</h3>
				<p class="playlist-empty-sub">This playlist doesn't exist or the link is broken.</p>
				<a href="/" class="playlist-btn-ghost" data-replace>Go Home</a>
			</section>
		`);

	const privateState = () =>
		buildNode(`
			<section class="playlist-mob-sub playlist-mob-sub--centered" id="playlist-mob-private" data-content="private">
				<div class="playlist-empty-icon"><i class="bi bi-lock-fill"></i></div>
				<h3 class="playlist-empty-title">This playlist is private</h3>
				<p class="playlist-empty-sub">Only the creator can view this playlist.</p>
			</section>
		`);

	const errorState = () =>
		buildNode(`
			<section class="playlist-mob-sub playlist-mob-sub--centered" id="playlist-mob-error" data-content="error">
				<div class="playlist-error-icon"><i class="bi bi-exclamation-triangle-fill"></i></div>
				<h3 class="playlist-error-title">Something went wrong</h3>
				<p class="playlist-error-sub">We couldn't load this playlist.</p>
				<button class="playlist-btn-accent" data-playlist-retry>Try Again</button>
			</section>
		`);

	const skeletonState = () =>
		buildNode(`
			<section class="playlist-mob-sub" id="playlist-mob-skeleton" data-content="skeleton">
				<div class="playlist-mob-scroll">
					<div class="playlist-sk playlist-sk--cover-lg" style="margin:0 auto"></div>
					<div style="display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px">
						<div class="playlist-sk playlist-sk--text-lg" style="width:180px"></div>
						<div class="playlist-sk playlist-sk--text-sm" style="width:120px"></div>
					</div>
				</div>
			</section>
		`);

	const getStateView = (state) => {
		switch (state) {
			case "notFound":
				return notFoundState();
			case "private":
				return privateState();
			case "content":
				return contentState();
			case "error":
				return errorState();
			default:
				return skeletonState();
		}
	};

	root.append(getStateView(state));
	return root.getElement();
};
