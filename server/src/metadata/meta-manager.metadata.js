const { selectCover, parseBuffer } = require("music-metadata");
const { v4: uuidV4 } = require("uuid");
const {
	storeTrack,
	storeTrackCover,
	deleteObject,
	BUCKETS,
} = require("../services/s3.service");
const ImageModel = require("../models/image.model");
const TrackModel = require("../models/track.model");
const sharp = require("sharp");
const appConfig = require("../config/app.config");
const { stripId3v2 } = require("../helpers/strip-id3.helper");

const isProduction = process.env.NODE_ENV === "production";

// ── Private helpers ──────────────────────────────────────────────────────────

/**
 * Generate a unique name with a human-readable timestamp prefix.
 */
const generateUniqueName = (prefix) => {
	const now = new Date();
	const date = now.toDateString().replace(/ /g, "-");
	const time = now.toTimeString().slice(0, 8).replace(/:/g, "-");
	return `${appConfig.appName}-${prefix}-${uuidV4()}-${date}-${time}`;
};

/**
 * Upload the cover art embedded in track metadata to Cloudinary/S3,
 * then create and return an ImageModel record.
 */
const processTrackCover = async (user, common) => {
	const pictures = Array.isArray(common?.picture) ? common.picture : null;
	if (!pictures?.length) return null;

	const cover = selectCover(pictures);
	if (!cover?.data) return null;

	let dimensions = { width: 0, height: 0 };
	try {
		const meta = await sharp(cover.data).metadata();
		if (meta.width && meta.height) {
			dimensions = { width: meta.width, height: meta.height };
		}
	} catch (err) {
		console.warn(
			"[MetaManager] Could not read cover dimensions:",
			err.message,
		);
	}

	const coverName = generateUniqueName("Cover");
	cover.fileName = coverName;

	const storedImage = await storeTrackCover(cover);
	if (!storedImage) return null;

	try {
		const image = await ImageModel.create({
			uuid: uuidV4(),
			user,
			name: coverName,
			category: "cover",
			format: cover.format ?? "image/jpeg",
			size: Buffer.byteLength(cover.data),
			dimensions,
			storage: storedImage,
		});
		return image._id;
	} catch (err) {
		console.error("[MetaManager] ImageModel.create failed:", err);
		return null;
	}
};

/**
 * Shape raw music-metadata output into a clean TrackModel payload.
 */
const buildTrackPayload = (file, trackKey, coverId, metadata, data = {}) => {
	const common = metadata?.common ?? {};
	const format = metadata?.format ?? {};

	// Track endpoint switches between Backblaze API and local MinIO link
	const trackBaseUrl = isProduction
		? process.env.B2_ENDPOINT
		: process.env.MINIO_ENDPOINT || "http://127.0.0.1:9000";

	// Turn any incoming value into a clean, de-duplicated array of strings
	const toArray = (v) => (Array.isArray(v) ? v : v ? [v] : []);
	const clean = (list) => [
		...new Set(list.map((g) => String(g).trim()).filter(Boolean)),
	];
	const reqGenres = clean(toArray(data.genre));
	const metaGenres = clean(toArray(common.genre));

	// The genre the user picked wins; tags inside the file are only a fallback
	const genre = reqGenres.length
		? reqGenres
		: metaGenres.length
			? metaGenres
			: ["Unknown"];

	return {
		uuid: uuidV4(),
		size: String(file.size),
		name: file.originalname ?? null,
		artist: data.artist?.trim() || common.artist || "Unknown Artist",
		artists: data.artist?.trim()
			? [data.artist.trim()]
			: (common.artists ?? []),
		album: common.album ?? null,
		bitrate: format.bitrate ?? null,
		codec: format.codec ?? null,
		duration: Number.isFinite(format.duration)
			? Math.round(format.duration)
			: null,
		hasAudio: format.hasAudio ?? false,
		hasVideo: format.hasVideo ?? false,
		hasCover: !!coverId,
		title: cleanTitle(
			data.title?.trim() || common.title || file.originalname,
		),
		sampleRate: format.sampleRate ?? null,
		year: common.year ?? null,
		format: file.mimetype ?? "audio/mpeg",
		cover: coverId ?? null,
		videoId: null,
		storage: {
			key: trackKey,
			baseUrl: trackBaseUrl,
			type: "s3",
		},
		genre,
		visibility: data.visibility ?? "public",
	};
};

// ── Public API ─────────────────────────────────────────────────────────────────

/**
 * Full pipeline: parse → upload cover → upload track → save to DB.
 */
const processTrack = async (userId, file, data) => {
	if (!file || typeof file !== "object") {
		console.error("[MetaManager] Invalid file object");
		return null;
	}

	// ── 1. Parse metadata from buffer ─────────────────────────────────────────
	let metadata;
	try {
		metadata = await parseBuffer(file.buffer, { mimeType: file.mimetype });
	} catch (err) {
		console.error("[MetaManager] parseBuffer failed:", err.message);
		throw new UploadError(
			"We couldn't read this file. Is it a valid audio file?",
			422,
		);
	}
	if (
		metadata.format?.hasAudio === false ||
		!(metadata.format?.duration > 0)
	) {
		throw new UploadError("This file doesn't contain playable audio.", 422);
	}

	// ── 2. Upload cover art (non-blocking if absent) ───────────────────────────
	const coverId = await processTrackCover(userId, metadata.common);

	// ── 2b. Drop the embedded ID3 tag so playback starts at the first audio byte ──
	if (
		file.mimetype === "audio/mpeg" ||
		file.mimetype === "audio/mp3" ||
		/\.mp3$/i.test(file.originalname ?? "")
	) {
		const stripped = stripId3v2(file.buffer);
		if (stripped !== file.buffer) {
			file.buffer = stripped;
			file.size = stripped.length;
		}
	}

	// ── 3. Upload track to S3/B2 ───────────────────────────────────────────────
	const trackName = generateUniqueName("Track");
	const trackKey = await storeTrack(file, trackName);
	if (!trackKey) {
		throw new UploadError(
			"Storage is unavailable right now. Please try again.",
			503,
		);
	}

	const payload = buildTrackPayload(file, trackKey, coverId, metadata, data);
	try {
		return await TrackModel.create({ ...payload, user: userId });
	} catch (err) {
		console.error("[MetaManager] TrackModel.create failed:", err);
		// don't leave an unreferenced audio file behind
		await deleteObject({ bucket: BUCKETS.tracks, key: trackKey }).catch(
			() => {},
		);
		if (coverId) await ImageModel.deleteOne({ _id: coverId }).catch(() => {});
		return null;
	}
};

class UploadError extends Error {
	constructor(message, status = 400) {
		super(message);
		this.status = status;
	}
}

const cleanTitle = (raw) => {
	const t = String(raw ?? "")
		.replace(/\.(mp3|wav|flac|aac|m4a|ogg)$/i, "") // extension
		.replace(/_+/g, " ")
		.replace(/\b(www\.)?[a-z0-9-]+\.(com|net|org|ng|co|info)\b/gi, "") // site tags
		.replace(
			/[([]\s*(official\s*)?(music\s*)?(video|audio|lyrics?|lyric video|visuali[sz]er|hd|hq|\d+\s*kbps)[^)\]]*[)\]]/gi,
			"",
		)
		.replace(/^\s*\d{1,3}\s*[-–.)]\s+/, "") // "01 - "
		.replace(/\s{2,}/g, " ")
		.replace(/^[\s\-–]+|[\s\-–]+$/g, "")
		.trim();
	return t || "Untitled";
};

module.exports = { processTrack, UploadError };
