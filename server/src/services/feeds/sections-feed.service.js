const mongoose = require("mongoose");
const TrackModel = require("../../models/track.model");
const { toTrackPayload } = require("../../helpers/feed-transformers.helper");

const IMAGE_POPULATE = { path: "cover", select: "storage" };

// Each section = a sort + the field its cursor is built on.
// Keyset paging (value + _id) so rankings that change don't skip or repeat tracks.
const SECTIONS = {
	new: { sort: { createdAt: -1, _id: -1 }, field: "createdAt", isDate: true },
	top: { sort: { likeCount: -1, _id: -1 }, field: "likeCount", isDate: false },
};

const encodeCursor = (doc, { field, isDate }) =>
	Buffer.from(
		JSON.stringify({
			v: isDate ? new Date(doc[field]).toISOString() : (doc[field] ?? 0),
			id: String(doc._id),
		}),
	).toString("base64url");

const decodeCursor = (cursor, { isDate }) => {
	try {
		const { v, id } = JSON.parse(Buffer.from(cursor, "base64url").toString());
		if (!mongoose.isValidObjectId(id)) return null;
		const value = isDate ? new Date(v) : Number(v);
		if (isDate ? Number.isNaN(value.getTime()) : !Number.isFinite(value))
			return null;
		return { value, id: new mongoose.Types.ObjectId(id) };
	} catch {
		return null;
	}
};

/**
 * @returns {{ items: object[], nextCursor: string|null }}  items are toTrackPayload shapes
 * @throws  Error with status 400 on an unknown section key or a bad cursor
 */
const getSectionPage = async ({ key, limit = 5, cursor }) => {
	const cfg = SECTIONS[key];
	if (!cfg) {
		const err = new Error("Unknown section");
		err.status = 400;
		throw err;
	}
	const limitNum = Math.min(20, Math.max(1, parseInt(limit) || 5));

	const filter = { visibility: "public" };
	if (cursor) {
		const c = decodeCursor(cursor, cfg);
		if (!c) {
			const err = new Error("Invalid cursor");
			err.status = 400;
			throw err;
		}
		filter.$or = [
			{ [cfg.field]: { $lt: c.value } },
			{ [cfg.field]: c.value, _id: { $lt: c.id } },
		];
	}

	const docs = await TrackModel.find(filter)
		.sort(cfg.sort)
		.limit(limitNum + 1)
		.populate(IMAGE_POPULATE)
		.lean({ virtuals: true });

	const hasMore = docs.length > limitNum;
	if (hasMore) docs.pop();

	return {
		items: await Promise.all(docs.map(toTrackPayload)),
		nextCursor: hasMore ? encodeCursor(docs[docs.length - 1], cfg) : null,
	};
};

module.exports = { getSectionPage, SECTION_KEYS: Object.keys(SECTIONS) };
