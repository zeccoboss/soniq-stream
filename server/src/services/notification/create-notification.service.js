const Notification = require("../../models/notification.model");
const Settings = require("../../models/settings.model");

// which Settings toggle controls each type ("system" is always delivered)
const SETTING_FOR_TYPE = {
	follow: "followers",
	upload: "uploads",
	like: "likes",
};
const SETTING_DEFAULTS = { followers: true, uploads: true, likes: false };
const DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000;

const createNotification = async ({
	recipient,
	actor = null,
	type,
	targetType = null,
	targetId = null,
	message = null,
}) => {
	if (!recipient || !type) {
		console.error("[Notification]: recipient and type are required.");
		return null;
	}
	if (actor && String(actor) === String(recipient)) return null;

	// respect the recipient's notification settings
	const key = SETTING_FOR_TYPE[type];
	if (key) {
		const prefs = await Settings.findOne({ user: recipient })
			.select("notifications")
			.lean();
		const enabled = prefs?.notifications?.[key] ?? SETTING_DEFAULTS[key];
		if (!enabled) return null;
	}

	// same actor + type + target within 24h = same notification (stops like/unlike spam)
	if (actor) {
		const since = new Date(Date.now() - DEDUPE_WINDOW_MS);
		const existing = await Notification.findOne({
			recipient,
			actor,
			type,
			targetType,
			targetId,
			createdAt: { $gte: since },
		}).select("_id");
		if (existing) return null;
	}

	return Notification.create({
		recipient,
		actor,
		type,
		targetType,
		targetId,
		message,
	});
};

/** Fan-out: tell followers about a new public upload (one insertMany, honours settings). */
const notifyFollowersOfUpload = async ({ uploaderId, track }) => {
	const User = require("../../models/user.model");
	const uploader = await User.findById(uploaderId)
		.select("followersId")
		.lean();
	const ids = uploader?.followersId ?? [];
	if (!ids.length) return;

	const off = await Settings.find({
		user: { $in: ids },
		"notifications.uploads": false,
	})
		.select("user")
		.lean();
	const offSet = new Set(off.map((s) => String(s.user)));

	const docs = ids
		.filter((id) => !offSet.has(String(id)))
		.map((recipient) => ({
			recipient,
			actor: uploaderId,
			type: "upload",
			targetType: "Track",
			targetId: track._id,
		}));
	if (docs.length) await Notification.insertMany(docs, { ordered: false });
};

module.exports = { createNotification, notifyFollowersOfUpload };
