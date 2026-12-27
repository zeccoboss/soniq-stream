import { buildCoverGridHTML } from "@zecco/helpers/cover-grid.js";

export const formatTrackCount = (n = 0) => `${n} track${n === 1 ? "" : "s"}`;
export const isOwnerOfPlaylist = (playlist) => !!playlist?.viewer?.isOwner;
export const hasSavedPlaylist = (playlist) => !!playlist?.viewer?.hasSaved;

export const getPlaylistImageUrl = (image) => {
	if (typeof image === "string") return image;
	if (image?.url) return image.url;
	const { baseUrl, key, type } = image?.storage ?? {};
	if (!baseUrl) return "";
	// Cloudinary stores the complete delivery URL in baseUrl; appending the
	// storage key creates an invalid URL. Track and playlist covers both use
	// this resolver, so keep the behavior consistent across the page.
	if (type === "cloudinary" || /res\.cloudinary\.com|\/upload\//.test(baseUrl)) {
		return baseUrl;
	}
	if (!key) return baseUrl;
	try {
		return new URL(key, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).href;
	} catch {
		return "";
	}
};

export const getPlaylistTrackTitle = (track) =>
	track?.title?.trim() || track?.name?.trim() || "Untitled track";

export const getPlaylistTrackArtist = (track) =>
	track?.artist?.trim() || track?.artists?.filter(Boolean).join(", ") || "Unknown artist";

export const getPlaylistCoverImages = (playlist) => {
	const customCover = getPlaylistImageUrl(playlist?.cover);
	if (customCover) return [customCover];

	return [...new Set((playlist?.trackIds ?? [])
		.map((track) => getPlaylistImageUrl(track?.cover))
		.filter(Boolean))];
};

export const buildPlaylistCoverHTML = (playlist) =>
	buildCoverGridHTML(getPlaylistCoverImages(playlist)).replace(
		'class="cover-grid',
		'class="playlist-cover-lg cover-grid',
	);

export const getPlaylistDuration = (tracks = []) => {
	const seconds = tracks.reduce(
		(total, track) => total + (Number(track?.duration) || 0),
		0,
	);
	const minutes = Math.floor(seconds / 60);
	const hours = Math.floor(minutes / 60);
	const remainingMinutes = minutes % 60;
	if (hours)
		return `${hours} hr${remainingMinutes ? ` ${remainingMinutes} min` : ""}`;
	return `${minutes} min`;
};
