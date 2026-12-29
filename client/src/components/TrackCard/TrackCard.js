import { store } from "@zecco/store";
import { viewNavigate } from "@zecco/utils/view-navigate.js";
import { showOptionsMenu } from "@zecco/components/OptionsMenu/OptionsMenu.js";
import { buildTrackActions } from "@zecco/helpers/track-options.js";
import { isTrackLiked, toggleTrackLiked, paintTrackLike } from "@zecco/helpers/track-like.js";
import { escapeHtml } from "@zecco/pages/Library/library.helpers.js";
import "./TrackCard.styles.css";

/**
 * Build the HTML for one track card. Pure template — no DOM writes,
 * no event binding. Pair with wireTrackCardClicks() for interactivity.
 *
 * @param {Object} track - shaped track from sanitizeTrackData (has uuid,
 *   cover.storage.baseUrl, user.uuid, isLiked if the API provides it)
 */
export const buildTrackCardHTML = (track) => `
	<div class="music_card" data-track-card-uuid="${escapeHtml(track.uuid)}">
		<div class="card_img_container">
			<img
				src="${escapeHtml(track?.cover?.url ?? "/src/assets/images/track-cover.png")}"
				class="card_img"
				alt=""
				width="50"
				height="50"
				loading="lazy"
				onerror="this.style.display='none'"
			/>
			<div class="card_overlay" data-track-play>
				<i class="bi bi-play-fill"></i>
			</div>
		</div>

		<div class="card_music_details">
			<h4 class="card_artist_name" data-track-artist>${escapeHtml(track?.artist ?? "Unknown artist")}</h4>
			<p class="card_music_title">${escapeHtml(track?.title ?? "Unknown title")}</p>
		</div>

		<div class="music_card_control">
			<button class="card_like_btn ${isTrackLiked(track) ? "card_like_btn--active" : ""}" data-track-like aria-pressed="${isTrackLiked(track)}" type="button">
				<i class="bi bi-heart${isTrackLiked(track) ? "-fill" : ""}"></i>
			</button>
			<button class="card_options_btn" data-track-options type="button">
				<i class="bi bi-three-dots"></i>
			</button>
		</div>
	</div>
`;

/** Render a list of tracks as cards, joined into one HTML string. */
export const renderTrackCards = (tracks = []) =>
	tracks.map(buildTrackCardHTML).join("");

/**
 * ONE delegated listener on whatever container you pass — safe across
 * re-renders since it lives on the ancestor, not the cards themselves.
 *
 * @param {Element} root
 * @param {Object} opts
 * @param {Array}    opts.tracks       - full list backing this render, used
 *   as the play queue so next/prev works (matches store.player.loadQueue)
 */
export const wireTrackCardClicks = (
	root,
	{ tracks = [], source = null, containerSelector = null } = {},
) => {
	root.addEventListener("click", async (e) => {
		const card = e.target.closest("[data-track-card-uuid]");
		if (!card) return;
		if (containerSelector && !card.closest(containerSelector)) return;
		const uuid = card.dataset.trackCardUuid;
		const track = tracks.find((t) => t.uuid === uuid);
		if (!track) return;

		// Like — optimistic UI, caller supplies the real API call
		if (e.target.closest("[data-track-like]")) {
			const btn = e.target.closest("[data-track-like]");
			btn.disabled = true;
			btn.classList.add("liked-pop");
			const liked = await toggleTrackLiked(track);
			if (typeof liked === "boolean") paintTrackLike(btn, liked);
			btn.disabled = false;
			setTimeout(() => btn.classList.remove("liked-pop"), 200);
			return;
		}

		// Artist name → their profile, as a view (doesn't move nav highlight)
		if (e.target.closest("[data-track-artist]")) {
			const profileIdentifier =
				new URLSearchParams(location.search).get("identifier") ??
				store.auth.user?.uuid;
			if (track.user?.uuid && track.user.uuid !== profileIdentifier) {
				viewNavigate("/profile", { identifier: track.user.uuid });
				return;
			}
		}

		// Track menus use the shared track sheet on mobile and compact menu on desktop.
		if (e.target.closest("[data-track-options]")) {
			const anchorBtn = e.target.closest("[data-track-options]");
			showOptionsMenu(anchorBtn, {
				...buildTrackActions(track, { section: "track-card", anchorEl: anchorBtn }),
			});
			return;
		}

		// Any other card click plays the track in the full list queue.
		const index = tracks.findIndex((t) => t.uuid === uuid);
		store.player.loadQueue(tracks, index, source);
	});
};
