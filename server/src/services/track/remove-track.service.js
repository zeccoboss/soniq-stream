const TrackModel = require("../../models/track.model");
const ImageModel = require("../../models/image.model");
const User = require("../../models/user.model");
const Playlist = require("../../models/playlist.model");
const Comment = require("../../models/comment.model");
const { deleteObject, BUCKETS } = require("../s3.service");

/**
 * Permanently removes a track: storage objects, cover, references, comments.
 * Ownership/permission checks are the CALLER's job.
 * @param {Object} track - a Mongoose Track document
 */
const removeTrack = async (track) => {
	await deleteObject({ bucket: BUCKETS.tracks, key: track.storage.key });

	if (track.cover) {
		try {
			const coverImage = await ImageModel.findById(track.cover);
			if (coverImage) {
				await deleteObject({
					bucket: BUCKETS.images,
					key: coverImage.storage.key,
					storageType: coverImage.storage.type, // only if your deleteObject takes it; otherwise drop this line
				});
				await ImageModel.findByIdAndDelete(track.cover);
			}
		} catch (err) {
			console.error("[removeTrack] Cover cleanup failed:", err);
		}
	}

	const trackId = track._id;
	await Promise.all([
		User.updateMany(
			{
				$or: [
					{ likedTracksIds: trackId },
					{ uploadsTracksId: trackId },
					{ recentTrackIds: trackId },
				],
			},
			{
				$pull: {
					likedTracksIds: trackId,
					uploadsTracksId: trackId,
					recentTrackIds: trackId,
				},
			},
		),
		Playlist.updateMany(
			{ trackIds: trackId },
			{ $pull: { trackIds: trackId } },
		),
		Comment.deleteMany({ track: trackId }),
	]);
	await TrackModel.findByIdAndDelete(trackId);
};

module.exports = { removeTrack };
