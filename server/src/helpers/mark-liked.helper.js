const User = require("../models/user.model");
const Track = require("../models/track.model");

/**
 * Adds `isLiked` to every track payload in the given lists (in place).
 * Guests get isLiked:false. Two small queries total, however many lists.
 * Payloads never carry _id, so we look the ids up here and compare internally.
 */
const markLiked = async (userId, ...lists) => {
	const items = lists.flat().filter(Boolean);
	if (!items.length) return;

	if (!userId) {
		items.forEach((t) => {
			t.isLiked = false;
		});
		return;
	}

	const uuids = [...new Set(items.map((t) => t.uuid))];

	const [user, tracks] = await Promise.all([
		User.findById(userId).select("likedTracksIds").lean(),
		Track.find({ uuid: { $in: uuids } })
			.select("uuid")
			.lean(),
	]);

	const likedIds = new Set((user?.likedTracksIds ?? []).map(String));
	const likedUuids = new Set(
		tracks.filter((t) => likedIds.has(String(t._id))).map((t) => t.uuid),
	);

	items.forEach((t) => {
		t.isLiked = likedUuids.has(t.uuid);
	});
};

module.exports = { markLiked };
