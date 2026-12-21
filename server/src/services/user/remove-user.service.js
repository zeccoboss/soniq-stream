const User = require("../../models/user.model");
const Track = require("../../models/track.model");
const Playlist = require("../../models/playlist.model");
const Comment = require("../../models/comment.model");
const Image = require("../../models/image.model");
const Settings = require("../../models/settings.model");
const Notification = require("../../models/notification.model");
const RecentPlay = require("../../models/recent-plays-model");
const { removeTrack } = require("../track/remove-track.service");
const { deleteObject, BUCKETS } = require("../s3.service");

/**
 * Permanently removes a user and everything that hangs off them.
 * Permission checks (owner/admin, last-admin, password) are the CALLER's job.
 * Safe to retry: the account document is deleted last, and every step is idempotent.
 * @param {Object} user - a Mongoose User doc (needs at least _id)
 */
const removeUser = async (user) => {
	const userId = user._id;

	// 0. Their likes on other people's tracks: take them back out of likeCount,
	//    then clear the list so a retry can never subtract twice.
	const mine = await User.findById(userId).select("likedTracksIds").lean();
	if (mine?.likedTracksIds?.length) {
		await Track.updateMany(
			{ _id: { $in: mine.likedTracksIds }, likeCount: { $gt: 0 } },
			{ $inc: { likeCount: -1 } },
		);
		await User.updateOne({ _id: userId }, { $set: { likedTracksIds: [] } });
	}

	// 1. Tracks: storage, covers, likes, playlist entries, comments (shared logic)
	const tracks = await Track.find({ user: userId });
	for (const track of tracks) {
		await removeTrack(track); // sequential, so we don't hammer storage
	}

	// 2. Their playlists (and anyone's saved copies of them)
	const playlists = await Playlist.find({ user: userId }).select("_id");
	const playlistIds = playlists.map((p) => p._id);
	if (playlistIds.length) {
		await User.updateMany(
			{ savedPlaylistIds: { $in: playlistIds } },
			{ $pull: { savedPlaylistIds: { $in: playlistIds } } },
		);
		await Notification.deleteMany({
			targetType: "Playlist",
			targetId: { $in: playlistIds },
		});
		await Playlist.deleteMany({ _id: { $in: playlistIds } });
	}

	// 3. Their footprint on other people's data
	await Promise.all([
		User.updateMany(
			{ followersId: userId },
			{ $pull: { followersId: userId } },
		),
		User.updateMany(
			{ followingId: userId },
			{ $pull: { followingId: userId } },
		),
		Playlist.updateMany(
			{ savedByIds: userId },
			{ $pull: { savedByIds: userId } },
		),
		Comment.deleteMany({ user: userId }),
		RecentPlay.deleteMany({ user: userId }),
		Settings.deleteMany({ user: userId }),
		Notification.deleteMany({
			$or: [
				{ recipient: userId },
				{ actor: userId },
				{ targetType: "User", targetId: userId },
			],
		}),
	]);

	// 4. Whatever images they still own (avatar, banner, playlist covers)
	const images = await Image.find({ user: userId });
	for (const img of images) {
		await deleteObject({ bucket: BUCKETS.images, key: img.storage.key });
	}
	await Image.deleteMany({ user: userId });

	// 5. Finally the account itself
	await User.findByIdAndDelete(userId);
};

module.exports = { removeUser };
