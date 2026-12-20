const library = require("../../services/feeds/library-feed.service");
const User = require("../../models/user.model");
const Track = require("../../models/track.model");

const MAX_RECENT = 50;

const parsePaging = ({ page, limit }) => ({
	page: Math.max(1, parseInt(page) || 1),
	limit: Math.min(50, Math.max(1, parseInt(limit) || 20)),
});

const handle = (fn, label) => async (req, res) => {
	try {
		const data = await fn(req.user._id, parsePaging(req.query));
		return res.status(200).json({ success: true, data });
	} catch (err) {
		console.error(`[Library] ${label}:`, err);
		return res
			.status(500)
			.json({ success: false, message: "Internal server error" });
	}
};

const recordPlay = async (req, res) => {
	try {
		const { trackUuid } = req.body;
		if (typeof trackUuid !== "string" || !trackUuid) {
			return res
				.status(400)
				.json({ success: false, message: "trackUuid is required" });
		}

		const track = await Track.findOne({ uuid: trackUuid }).select(
			"_id user visibility",
		);
		const isOwner = track && String(track.user) === String(req.user._id);
		if (!track || (track.visibility !== "public" && !isOwner)) {
			return res
				.status(404)
				.json({ success: false, message: "Track not found" });
		}

		// $pull and $push can't touch the same field in one update, so two steps:
		// drop any older copy, then put the track at the front and cap the list.
		await User.updateOne(
			{ _id: req.user._id },
			{ $pull: { recentTrackIds: track._id } },
		);
		await User.updateOne(
			{ _id: req.user._id },
			{
				$push: {
					recentTrackIds: {
						$each: [track._id],
						$position: 0,
						$slice: MAX_RECENT,
					},
				},
			},
		);

		// A real play now (replaces the count in the stream route)
		await Track.updateOne({ _id: track._id }, { $inc: { playCount: 1 } });

		return res.status(200).json({ success: true });
	} catch (err) {
		console.error("[Library] recordPlay:", err);
		return res
			.status(500)
			.json({ success: false, message: "Internal server error" });
	}
};

module.exports = {
	recordPlay: recordPlay,
	getSummary: handle(library.getSummary, "summary"),
	getLiked: handle(library.getLiked, "liked"),
	getUploads: handle(library.getUploads, "uploads"),
	getPlaylists: handle(library.getPlaylists, "playlists"),
	getFollowing: handle(library.getFollowing, "following"),
	getRecent: handle(library.getRecent, "recent"),
	getDashboard: handle(library.getDashboard, "dashboard"),
};
