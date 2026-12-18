export const formatTrackCount = (n = 0) => `${n} track${n === 1 ? "" : "s"}`;
export const isOwnerOfPlaylist = (playlist) => !!playlist?.viewer?.isOwner;
export const hasSavedPlaylist = (playlist) => !!playlist?.viewer?.hasSaved;

export const getPlaylistImageUrl = (image) => {
	if (image?.url) return image.url;
	const { baseUrl, key } = image?.storage ?? {};
	if (!baseUrl) return "";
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
