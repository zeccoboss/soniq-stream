const Track = require("../../models/track.model");
const { sanitizeTrackData } = require("../dto.service");
const { escapeRegex } = require("../../helpers/escape-regex.helper");

const getTracksFeed = async ({
	limit = 20,
	cursor,
	order = "desc",
	q,
} = {}) => {
	const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
	const sortOrder = order === "asc" ? 1 : -1;
	const conditions = [];

	const term = String(q || "")
		.trim()
		.slice(0, 60);
	if (term) {
		const rx = new RegExp(escapeRegex(term), "i");
		conditions.push({ $or: [{ title: rx }, { artist: rx }] });
	}

	if (cursor) {
		const decodedCursor = Buffer.from(cursor, "base64").toString("ascii");
		const [cursorTime, cursorId] = decodedCursor.split("_");
		const cursorDate = new Date(cursorTime);
		const op = order === "asc" ? "$gt" : "$lt";

		conditions.push({
			$or: [
				{ createdAt: { [op]: cursorDate } },
				{ createdAt: cursorDate, _id: { [op]: cursorId } },
			],
		});
	}

	const filter = conditions.length ? { $and: conditions } : {};

	const tracks = await Track.find(filter)
		.sort({ createdAt: sortOrder, _id: sortOrder })
		.limit(limitNum + 1)
		.populate({
			path: "user",
			select: "username email uuid avatar",
			populate: { path: "avatar", select: "storage name uuid" },
		})
		.populate("cover", "storage name uuid dimensions");

	const hasNextPage = tracks.length > limitNum;
	if (hasNextPage) tracks.pop();

	let nextCursor = null;
	if (hasNextPage) {
		const lastItem = tracks[tracks.length - 1];
		nextCursor = Buffer.from(
			`${lastItem.createdAt.toISOString()}_${lastItem._id}`,
		).toString("base64");
	}

	return {
		data: sanitizeTrackData(tracks),
		nextCursor,
		hasNextPage,
		count: tracks.length,
	};
};

module.exports = { getTracksFeed };
