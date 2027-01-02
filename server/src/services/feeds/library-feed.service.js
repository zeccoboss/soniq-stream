const User = require("../../models/user.model");
const Track = require("../../models/track.model");
const Playlist = require("../../models/playlist.model");
const { sanitizeTracksWithStream } = require("../media.service");

/**
 * Fetches the complete personal library for the authenticated user.
 * Groups content into Liked Tracks, Created Playlists, and Personal upload.
 * * @param {string} userId - The MongoDB _id of the user
 * @returns {Promise<Object>} The structured library data
 */
const getLibraryFeed = async (userId) => {
	try {
		// 1. Fetch the user and deep-populate the nested media references
		const userLibrary = await User.findById(userId)
			.select("likedTracksIds playlistIds uploadsTracksId")
			.populate({
				path: "likedTracksIds",
				select: "title artist duration cover uuid",
				populate: {
					path: "cover",
					select: "storage name dimensions", // Virtual 'url' will be included
				},
			})
			.populate({
				path: "playlistIds",
				select: "name uuid trackIds public",
				// Note: If playlists eventually get covers, populate them here
			})
			.populate({
				path: "uploadsTracksId",
				select: "title artist duration format size cover uuid",
				populate: {
					path: "cover",
					select: "storage name",
				},
			});

		if (!userLibrary) {
			throw new Error("User library context not found");
		}

		// 2. Structure the data for the SoniqStream UI
		// We format this to make it easy for the frontend to map over tabs
		return {
			summary: {
				totalLiked: userLibrary.likedTracksIds?.length || 0,
				totalPlaylists: userLibrary.playlistIds?.length || 0,
				totalUploads: userLibrary.uploadsTracksId?.length || 0,
			},
			sections: {
				likedTracks: userLibrary.likedTracksIds || [],
				playlists: userLibrary.playlistIds || [],
				upload: userLibrary.uploadsTracksId || [],
			},
			lastUpdated: new Date().toISOString(),
		};
	} catch (error) {
		console.error("Library Service Error:", error.message);
		throw error;
	}
};

const {
	sanitizeTrackData,
	sanitizeUserSearchResult,
} = require("../dto.service");

const TRACK_SELECT =
	"title artist duration cover user uuid storage.key hasAudio visibility";
const TRACK_POPULATE = [
	{ path: "cover", select: "storage uuid" },
	{
		path: "user",
		select: "username uuid avatar",
		populate: { path: "avatar", select: "storage" },
	},
];
const PLAYLIST_SELECT = "name uuid trackIds visibility cover";
const PLAYLIST_POPULATE = [{ path: "cover", select: "storage" }];

const PREVIEW_SCAN = 12; // look at each playlist's first 12 tracks…
const PREVIEW_MAX = 4; // …and keep up to 4 distinct covers

// Adds previewCovers to lean playlist docs (trackIds are still raw ObjectIds here).
// One query for all playlists on the page. Private tracks only count for their owner.
const withPreviewCovers = async (docs, viewerId) => {
	const ids = [
		...new Set(
			docs.flatMap((p) =>
				(p.trackIds ?? []).slice(0, PREVIEW_SCAN).map(String),
			),
		),
	];
	const tracks = ids.length
		? await Track.find({
				_id: { $in: ids },
				$or: [{ visibility: { $ne: "private" } }, { user: viewerId }],
			})
				.select("cover")
				.populate({ path: "cover", select: "storage" })
				.lean()
		: [];
	const storageById = new Map(
		tracks.map((t) => [String(t._id), t.cover?.storage ?? null]),
	);

	return docs.map((p) => {
		const seen = new Set();
		const previewCovers = [];
		for (const id of (p.trackIds ?? []).slice(0, PREVIEW_SCAN)) {
			const s = storageById.get(String(id));
			if (!s?.baseUrl) continue;
			const key = `${s.baseUrl}|${s.key}`;
			if (seen.has(key)) continue; // same album art repeated → skip
			seen.add(key);
			previewCovers.push({ storage: { baseUrl: s.baseUrl, key: s.key } });
			if (previewCovers.length === PREVIEW_MAX) break;
		}
		return { ...p, previewCovers };
	});
};

// Arrays append on like/upload, so newest = last → reverse, then slice a page
const pageIds = (ids = [], { page, limit }, { newestLast = true } = {}) => {
	const ordered = newestLast ? [...ids].reverse() : [...ids];
	const start = (page - 1) * limit;
	return { slice: ordered.slice(start, start + limit), total: ordered.length };
};

const buildPage = (items, total, { page, limit }) => ({
	items,
	total,
	page,
	limit,
	hasNextPage: page * limit < total,
});

// $in doesn't keep order, so put docs back in the order of the ids
const byIdOrder = (docs, ids) => {
	const map = new Map(docs.map((d) => [String(d._id), d]));
	return ids.map((id) => map.get(String(id))).filter(Boolean);
};

const toPlaylistCard = (p) => ({
	uuid: p.uuid,
	name: p.name,
	public: p.public,
	trackCount: p.trackIds?.length ?? 0, // raw ids now, so this is the real count
	cover: p.cover?.storage
		? {
				storage: {
					baseUrl: p.cover.storage.baseUrl,
					key: p.cover.storage.key,
				},
			}
		: (p.previewCovers?.[0] ?? null),
	previewCovers: p.cover?.storage ? [] : (p.previewCovers ?? []),
	visibility: p.visibility,
});

// Liked + recent share one shape: an id array on the user → paged tracks
const getIdListTracks = async (userId, field, paging, opts) => {
	const user = await User.findById(userId).select(field).lean();
	if (!user) throw new Error("User not found");
	const { slice, total } = pageIds(user[field], paging, opts);

	const docs = await Track.find({
		_id: { $in: slice },
		$or: [{ visibility: "public" }, { user: userId }], // hide tracks that went private
	})
		.select(TRACK_SELECT)
		.populate(TRACK_POPULATE)
		.lean();

	return buildPage(
		await sanitizeTracksWithStream(byIdOrder(docs, slice), userId),
		total,
		paging,
	);
};

const getLiked = (userId, paging) =>
	getIdListTracks(userId, "likedTracksIds", paging);
const getRecent = (userId, paging) =>
	getIdListTracks(userId, "recentTrackIds", paging, { newestLast: false }); // stored newest-first

const getUploads = async (userId, { page, limit }) => {
	const [docs, total] = await Promise.all([
		Track.find({ user: userId })
			.sort({ createdAt: -1, _id: -1 })
			.skip((page - 1) * limit)
			.limit(limit)
			.select(`${TRACK_SELECT} visibility playCount genre createdAt`)
			.populate(TRACK_POPULATE)
			.lean(),
		Track.countDocuments({ user: userId }),
	]);
	return buildPage(await sanitizeTracksWithStream(docs, userId), total, {
		page,
		limit,
	});
};

const getPlaylists = async (userId, paging) => {
	const user = await User.findById(userId).select("playlistIds").lean();
	if (!user) throw new Error("User not found");
	const { slice, total } = pageIds(user.playlistIds, paging);

	const docs = await Playlist.find({ _id: { $in: slice } })
		.select(PLAYLIST_SELECT)
		.populate(PLAYLIST_POPULATE)
		.lean();
	const withCovers = await withPreviewCovers(docs, userId);
	return buildPage(
		byIdOrder(withCovers, slice).map(toPlaylistCard),
		total,
		paging,
	);
};

// REAL follows: straight from followingId, never derived from tracks
const getFollowing = async (userId, paging) => {
	const user = await User.findById(userId).select("followingId").lean();
	if (!user) throw new Error("User not found");
	const { slice, total } = pageIds(user.followingId, paging);
	const docs = await User.find({ _id: { $in: slice } })
		.select("username uuid avatar")
		.populate({ path: "avatar", select: "storage" })
		.lean();
	return buildPage(
		sanitizeUserSearchResult(byIdOrder(docs, slice)),
		total,
		paging,
	);
};

// Overview: counts + a small playlist preview. No track lists.
const getSummary = async (userId) => {
	const user = await User.findById(userId)
		.select(
			"likedTracksIds playlistIds followingId followersId recentTrackIds",
		)
		.lean();
	if (!user) throw new Error("User not found");

	const previewIds = [...(user.playlistIds ?? [])].reverse().slice(0, 7);

	const [uploadCount, playTotals, playlistDocs] = await Promise.all([
		Track.countDocuments({ user: userId }),
		Track.aggregate([
			{ $match: { user: userId } },
			{ $group: { _id: null, total: { $sum: "$playCount" } } },
		]),
		Playlist.find({ _id: { $in: previewIds } })
			.select(PLAYLIST_SELECT)
			.populate(PLAYLIST_POPULATE)
			.lean(),
	]);

	const previewDocs = await withPreviewCovers(playlistDocs, userId);
	const playlists = byIdOrder(previewDocs, previewIds).map(toPlaylistCard);

	return {
		counts: {
			liked: user.likedTracksIds?.length ?? 0,
			uploads: uploadCount,
			plays: playTotals[0]?.total ?? 0,
			following: user.followingId?.length ?? 0,
			followers: user.followersId?.length ?? 0,
			recent: user.recentTrackIds?.length ?? 0,
			playlists: user.playlistIds?.length ?? 0,
		},
		playlists,
	};
};

// Dashboard extras: likes received, true top track, recent uploads with like counts
const getDashboard = async (userId) => {
	const mine = await Track.find({ user: userId }).select("_id").lean();
	const ids = mine.map((t) => t._id);

	const select = `${TRACK_SELECT} visibility playCount genre createdAt`;
	const [likeRows, topDocs, recentDocs] = await Promise.all([
		ids.length
			? User.aggregate([
					{ $match: { likedTracksIds: { $in: ids } } },
					{ $unwind: "$likedTracksIds" },
					{ $match: { likedTracksIds: { $in: ids } } },
					{ $group: { _id: "$likedTracksIds", likes: { $sum: 1 } } },
				])
			: [],
		Track.find({ user: userId })
			.sort({ playCount: -1, _id: -1 })
			.limit(1)
			.select(select)
			.populate(TRACK_POPULATE)
			.lean(),
		Track.find({ user: userId })
			.sort({ createdAt: -1, _id: -1 })
			.limit(10)
			.select(select)
			.populate(TRACK_POPULATE)
			.lean(),
	]);

	const likesById = new Map(likeRows.map((r) => [String(r._id), r.likes]));
	const likesReceived = likeRows.reduce((sum, r) => sum + r.likes, 0);

	// sanitizeTrackData strips _id, so attach counts by position (it maps 1:1)
	const withCounts = (docs) =>
		sanitizeTrackData(docs).map((t, i) => ({
			...t,
			playCount: docs[i].playCount ?? 0,
			likeCount: likesById.get(String(docs[i]._id)) ?? 0,
		}));

	return {
		likesReceived,
		topTrack: withCounts(topDocs)[0] ?? null,
		recentUploads: withCounts(recentDocs),
	};
};

module.exports = {
	getLibraryFeed, // legacy, delete once nothing calls it
	getSummary,
	getLiked,
	getUploads,
	getPlaylists,
	getFollowing,
	getRecent,
	getDashboard,
	withPreviewCovers,
};
