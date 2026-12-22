const TrackModel = require("../../models/track.model");
const UserModel = require("../../models/user.model");
const RecentPlayModel = require("../../models/recent-plays-model");

const { toTrackPayload } = require("../../helpers/feed-transformers.helper");

const LIST_SIZE = 10;
const COVER = { path: "cover", select: "storage" };

// null-safe: deleted or filtered-out tracks are skipped instead of crashing the feed
const toPayloads = (docs) =>
	Promise.all(docs.filter(Boolean).map(toTrackPayload));

const getPopular = () =>
	TrackModel.find({ visibility: "public" })
		.sort({ playCount: -1, _id: -1 })
		.limit(LIST_SIZE)
		.populate(COVER);

// A track is visible to a user if it's public, or they uploaded it themselves
const visibleTo = (userId) => ({
	$or: [{ visibility: "public" }, { user: userId }],
});

const getForYouFeed = async (userId) => {
	// ── Guest users ─────────────────────────────
	if (!userId) {
		return {
			isLoggedIn: false,
			hasEnoughData: false,
			needsGenres: false,
			recentPlays: [],
			liked: [],
			genreRecs: [],
			popularRightNow: await toPayloads(await getPopular()),
			topGenre: null,
		};
	}

	// ── Recent plays (visible only, capped) ──────
	const recentDocs = await RecentPlayModel.find({ userId })
		.sort({ updatedAt: -1 })
		.limit(LIST_SIZE * 2)
		.populate({
			path: "TrackId",
			match: visibleTo(userId),
			populate: COVER,
		});

	const recentTracks = recentDocs
		.map((doc) => doc.TrackId)
		.filter(Boolean)
		.slice(0, LIST_SIZE);

	// ── Liked (newest first, capped, visible only) ─
	const user = await UserModel.findById(userId)
		.select("likedTracksIds genres")
		.lean();

	const allLikedIds = user?.likedTracksIds ?? [];
	// the newest like is pushed last, so take the tail and flip it
	const recentLikedIds = allLikedIds.slice(-LIST_SIZE * 2).reverse();

	const likedDocs = recentLikedIds.length
		? await TrackModel.find({
				_id: { $in: recentLikedIds },
				...visibleTo(userId),
			}).populate(COVER)
		: [];

	const likedById = new Map(likedDocs.map((t) => [String(t._id), t]));
	const likedTracks = recentLikedIds
		.map((id) => likedById.get(String(id)))
		.filter(Boolean)
		.slice(0, LIST_SIZE);

	// ── Top genre from listening, else sign-up genres ─
	const genreCount = {};
	for (const track of [...recentTracks, ...likedTracks]) {
		for (const genre of track.genre || []) {
			genreCount[genre] = (genreCount[genre] || 0) + 1;
		}
	}
	const listeningTop =
		Object.entries(genreCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

	// Email sign-ups picked genres; OAuth users have an empty list
	const profileGenres = user?.genres ?? [];
	const seedGenres = listeningTop ? [listeningTop] : profileGenres;
	const topGenre = listeningTop ?? profileGenres[0] ?? null;

	// ── Genre recommendations (fresh stuff only) ──
	let genreRecDocs = [];
	if (seedGenres.length) {
		const seenIds = [...allLikedIds, ...recentTracks.map((t) => t._id)];
		genreRecDocs = await TrackModel.find({
			visibility: "public",
			genre: { $in: seedGenres },
			_id: { $nin: seenIds },
			user: { $ne: userId },
		})
			.sort({ playCount: -1, _id: -1 })
			.limit(LIST_SIZE)
			.populate(COVER);
	}

	const [recentPlays, liked, genreRecs, popularRightNow] = await Promise.all([
		toPayloads(recentTracks),
		toPayloads(likedTracks),
		toPayloads(genreRecDocs),
		getPopular().then(toPayloads),
	]);

	return {
		isLoggedIn: true,
		hasEnoughData:
			recentPlays.length > 0 || liked.length > 0 || genreRecs.length > 0,
		needsGenres: !topGenre, // no listening history and no profile genres
		recentPlays,
		liked,
		genreRecs,
		popularRightNow,
		topGenre,
	};
};

module.exports = { getForYouFeed };
