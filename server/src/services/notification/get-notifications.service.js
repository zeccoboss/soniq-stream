const Notification = require("../../models/notification.model");

const MAX_LIMIT = 50;

const getNotifications = async ({ userId, cursor, limit = 20 }) => {
	const take = Math.min(Math.max(Number(limit) || 20, 1), MAX_LIMIT);
	const query = { recipient: userId };
	if (cursor) {
		const date = new Date(cursor);
		if (!Number.isNaN(date.getTime())) query.createdAt = { $lt: date };
	}

	const notifications = await Notification.find(query)
		.sort({ createdAt: -1 })
		.limit(take)
		.populate({
			path: "actor",
			select: "uuid username avatar",
			populate: { path: "avatar", select: "storage" },
		})
		.populate({
			path: "targetId",
			select: "uuid title name username content",
		})
		.lean();

	const nextCursor =
		notifications.length === take
			? notifications[notifications.length - 1].createdAt
			: null;

	return { notifications, nextCursor };
};

module.exports = { getNotifications };
