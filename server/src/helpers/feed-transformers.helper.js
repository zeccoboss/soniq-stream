const { createStreamPayload } = require("../services/media.service");

// Cloudinary resizes on the fly: cards want ~600px in a modern format,
// not the original upload. Skips URLs that already carry a transformation.
const CLOUDINARY_FEED_TRANSFORM = "f_auto,q_auto,w_600,c_limit";

const optimizeCloudinary = (url) => {
	if (typeof url !== "string") return url;
	if (!url.includes("res.cloudinary.com") || !url.includes("/upload/"))
		return url;
	if (/\/upload\/(?:[a-z]{1,3}_[^/]*\/)/.test(url)) return url;
	return url.replace("/upload/", `/upload/${CLOUDINARY_FEED_TRANSFORM}/`);
};

const getImageUrl = (image) => {
	if (!image?.storage) return null;
	if (image.storage.type === "cloudinary" && image.storage.baseUrl) {
		return optimizeCloudinary(image.storage.baseUrl);
	}
	if (
		typeof image.storage.baseUrl === "string" &&
		(image.storage.baseUrl.includes("/upload/") ||
			image.storage.baseUrl.includes("res.cloudinary.com"))
	) {
		return optimizeCloudinary(image.storage.baseUrl);
	}

	return new URL(image.storage.key, image.storage.baseUrl).href;
};

/**
 * Strips out web domains, extensions, separators, and underscores
 * to make raw metadata look immaculate in the UI.
 */
const cleanTitle = (title, fallback = "Unknown Track") => {
	if (!title) return fallback;

	let clean = String(title)
		.replace(/\.(mp3|wav|m4a|flac|aac|ogg)$/i, "") // 1. audio extension
		.replace(/_/g, " "); // 2. underscores first, so "site.com_" becomes "site.com "

	// 3. promo tails after a separator: " | Swahilisongs", " - TrendyBeatz.com"
	clean = clean.replace(
		/\s*[|\\\-–—]+\s*(?:trendybeatz|swahilisongs|xclusiveloaded|justnaija|tooxclusive|val9ja|ceenaija|[a-z0-9]+\.(?:com|net|org|ng|info|biz)).*$/i,
		"",
	);

	// 4. loose domains, known TLDs only ("Mr.Eazi" and "ft.Davido" survive)
	clean = clean.replace(/\b[a-z0-9]+\.(?:com|net|org|ng|info|biz)\b/gi, "");

	// 5. leftovers: empty brackets, dangling separators, double spaces
	clean = clean
		.replace(/\(\s*\)|\[\s*\]/g, "")
		.replace(/[\s|\\\-–—]+$/g, "")
		.replace(/\s+/g, " ")
		.trim();

	return clean || fallback;
};

const processMediaPayload = async (storageKey, expiresIn = 60 * 60 * 5) => {
	const [stream] = await Promise.all([
		createStreamPayload({
			storageKey,
			expiresIn,
		}),
	]);

	return {
		...stream,
	};
};

const toTrackPayload = async (track) => ({
	uuid: track.uuid,
	title: cleanTitle(track.title || track.name),
	name: track.name ?? null,
	artist: track.artist?.username || track.artist || "Unknown Artist",
	album: track.album ?? null,
	cover: getImageUrl(track.cover),
	playCount: track.playCount ?? 0,
	plays: track.playCount ?? 0,
	genre: track.genre?.[0] ?? null,
	duration: track.duration ?? 0,

	// Get the stream payload
	media: await processMediaPayload(track.storage.key),
});

const toArtistCard = (artist) => ({
	username: artist.username ?? "Unknown Artist",
	uuid: artist.uuid,
	avatar: getImageUrl(artist.avatar),
	uploadsCount: artist.uploadsCount ?? 0,
});

module.exports = {
	toTrackPayload,
	toArtistCard,
	getImageUrl,
	cleanTitle,
};
