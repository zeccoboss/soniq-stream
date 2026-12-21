const TrackModel = require("../../models/track.model");
const { toTrackPayload } = require("../../helpers/feed-transformers.helper");
const { getSectionPage } = require("./sections-feed.service");

const IMAGE_POPULATE = {
	path: "cover",
	select: "storage",
};

// ── Discover Feed ─────────────────────────────────────
const getDiscoverFeed = async ({ limit = 10 }) => {
	const queryLimit = Math.min(50, Math.max(1, Number(limit)));

	const baseQuery = {
		visibility: "public",
	};

	// Helper function to keep queries dry and consistent
	const fetchTracks = (sortCriteria) =>
		TrackModel.find(baseQuery)
			.sort(sortCriteria)
			.limit(queryLimit)
			.select("-_id") // Excludes the _id field
			.populate(IMAGE_POPULATE)
			.lean({ virtuals: true });

	const [newPage, topPage, trending, popular] = await Promise.all([
		getSectionPage({ key: "new", limit: queryLimit }),
		getSectionPage({ key: "top", limit: queryLimit }),
		fetchTracks({ playCount: -1 }),
		fetchTracks({ playCount: -1 }),
	]);

	return {
		newUploads: newPage.items,
		trending: await Promise.all(trending.map(toTrackPayload)),
		topTracks: topPage.items,
		popular: await Promise.all(popular.map(toTrackPayload)),
		cursors: {
			newUploads: newPage.nextCursor,
			topTracks: topPage.nextCursor,
		},
	};
};

module.exports = {
	getDiscoverFeed,
};
