const { getSignedUrl, BUCKETS } = require("./s3.service");
const { sanitizeTrackData } = require("./dto.service");

const STREAM_TTL = 5 * 60 * 60; // seconds

const createStreamPayload = async ({ storageKey, expiresIn }) => {
	const url = await getSignedUrl({
		bucket: BUCKETS.tracks,
		key: storageKey,
		expiresIn,
	});

	return {
		stream: {
			url,
			expiresIn,
		},
	};
};

const createTrackDownloadPayload = async ({ storageKey, expiresIn }) => {
	const url = await getSignedUrl({
		bucket: BUCKETS.tracks,
		key: storageKey,
		expiresIn,
	});

	return {
		download: {
			url,
			expiresIn,
		},
	};
};

// Public and unlisted tracks stream for everyone; private ones only for the owner.
const canStream = (track, viewerId) => {
	if (!track?.storage?.key || track.hasAudio === false) return false;
	if (track.visibility !== "private") return true;
	const owner = track.user?._id ?? track.user;
	return !!viewerId && String(owner) === String(viewerId);
};

// Signs BEFORE sanitizing, because sanitizeTrackData strips `storage`.
// Accepts one track or an array and returns the same shape, with
// `media: { stream: { url, expiresIn } }` on every track the viewer may play.
const sanitizeTracksWithStream = async (data, viewerId = null) => {
	if (!data) return null;
	const list = Array.isArray(data) ? data : [data];

	const media = await Promise.all(
		list.map((track) =>
			canStream(track, viewerId)
				? createStreamPayload({
						storageKey: track.storage.key,
						expiresIn: STREAM_TTL,
					})
				: null,
		),
	);

	const clean = sanitizeTrackData(list);
	const out = clean.map((track, i) =>
		media[i] ? { ...track, media: media[i] } : track,
	);
	return Array.isArray(data) ? out : out[0];
};

module.exports = {
	createStreamPayload,
	createTrackDownloadPayload,
	sanitizeTracksWithStream,
};
