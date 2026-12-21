require("dotenv").config();
const mongoose = require("mongoose");
const { connectDB } = require("../src/config/db.config");
const User = require("../src/models/user.model");
const Track = require("../src/models/track.model");
const Notification = require("../src/models/notification.model");

(async () => {
	await connectDB();

	// todo: remove this once we have a proper migration system in place. This is just a one-off script to fix likeCount on tracks after the recent bug that caused them to be wrong.
	console.log(
		"Connected to:",
		mongoose.connection.host,
		"/",
		mongoose.connection.name,
	);

	// 1. Recount likes from the source of truth (users' likedTracksIds)
	const rows = await User.aggregate([
		{ $unwind: "$likedTracksIds" },
		{ $group: { _id: "$likedTracksIds", n: { $sum: 1 } } },
	]);
	await Track.updateMany({}, { $set: { likeCount: 0 } });
	if (rows.length) {
		await Track.bulkWrite(
			rows.map((r) => ({
				updateOne: {
					filter: { _id: r._id },
					update: { $set: { likeCount: r.n } },
				},
			})),
		);
	}
	console.log(`likeCount set on ${rows.length} tracks`);

	// 2. Production has autoIndex off: create any missing indexes (safe, only adds)
	await Promise.all([
		User.createIndexes(),
		Track.createIndexes(),
		Notification.createIndexes(),
	]);
	console.log("indexes ensured");

	await mongoose.disconnect();
})().catch((e) => {
	console.error(e);
	process.exit(1);
});
