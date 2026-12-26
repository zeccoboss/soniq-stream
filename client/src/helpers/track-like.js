import { trackService } from "@zecco/services/api/track.service.js";
import { requireAuth } from "@zecco/utils/require-auth.js";
import { toast } from "@zecco/components/Toast/Toast.js";

const likedByUuid = new Map();
export const TRACK_LIKED_CHANGED = "track:liked-changed";

export const isTrackLiked = (track) => {
	if (!track?.uuid) return false;
	return likedByUuid.has(track.uuid) ? likedByUuid.get(track.uuid) : Boolean(track.isLiked);
};

export const setTrackLiked = (uuid, liked, sourceTrack = null) => {
	if (!uuid || typeof liked !== "boolean") return;
	likedByUuid.set(uuid, liked);
	if (sourceTrack) sourceTrack.isLiked = liked;
	const detail = { uuid, liked };
	window.dispatchEvent(new CustomEvent(TRACK_LIKED_CHANGED, { detail }));
	return liked;
};

export const rememberLikedTracks = (tracks = []) => {
	for (const track of tracks) if (track?.uuid) likedByUuid.set(track.uuid, true);
};

export const toggleTrackLiked = async (track) => {
	if (!track?.uuid || !requireAuth("like tracks")) return null;
	try {
		const result = await trackService.likeTrack(track.uuid);
		if (typeof result?.liked !== "boolean") return null;
		return setTrackLiked(track.uuid, result.liked, track);
	} catch {
		toast({ message: "Couldn't update your likes.", type: "error" });
		return null;
	}
};

export const paintTrackLike = (button, liked) => {
	button.classList.toggle("is-liked", liked);
	button.classList.toggle("liked", liked);
	button.classList.toggle("card_like_btn--active", liked);
	button.classList.toggle("home-card-like--liked", liked);
	button.setAttribute("aria-pressed", String(liked));
	button.setAttribute("aria-label", liked ? "Unlike track" : "Like track");
	const icon = button.querySelector("i");
	if (icon) icon.className = `bi bi-heart${liked ? "-fill" : ""}`;
};

window.addEventListener(TRACK_LIKED_CHANGED, ({ detail }) => {
	if (!detail?.uuid) return;
	document.querySelectorAll("[data-track-like]").forEach((button) => {
		const owner = button.closest("[data-uuid], [data-track-uuid], [data-track-card-uuid], [data-search-track], [data-playlist-track-uuid]");
		const uuid = owner?.dataset.uuid ?? owner?.dataset.trackUuid ?? owner?.dataset.trackCardUuid ?? owner?.dataset.searchTrack ?? owner?.dataset.playlistTrackUuid;
		if (uuid === detail.uuid) paintTrackLike(button, detail.liked);
	});
	document.querySelectorAll(`[data-track-like-uuid="${CSS.escape(detail.uuid)}"]`).forEach((button) => paintTrackLike(button, detail.liked));
});
