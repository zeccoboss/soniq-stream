const TrackModel = require("../../models/track.model");
const { getSignedUrl, BUCKETS } = require("../../services/s3.service");

const STREAM_URL_TTL = 5 * 60 * 60; // seconds, matches your docs

const streamTrack = async (req, res) => {
	try {
		const track = await TrackModel.findOne({ uuid: req.params.uuid }).select(
			"user storage hasAudio visibility",
		);
		const isOwner = !!req.user && String(track.user) === String(req.user._id);

		if (!track) {
			return res
				.status(404)
				.json({ success: false, message: "Track not found" });
		}

		if (track.visibility !== "public" && !isOwner) {
			return res
				.status(404)
				.json({ success: false, message: "Track not found" }); // 404, not 403: don't confirm it exists
		}

		if (!track.hasAudio) {
			return res
				.status(422)
				.json({ success: false, message: "Track has no Track data" });
		}

		const streamUrl = await getSignedUrl({
			bucket: BUCKETS.tracks,
			key: track.storage.key,
			expiresIn: STREAM_URL_TTL,
		});

		if (!streamUrl) {
			return res
				.status(500)
				.json({ success: false, message: "Could not generate stream URL" });
		}

		//  updated to use returnDocument if you need the updated track data
		await TrackModel.findOneAndUpdate(
			{ uuid: req.params.uuid },
			{ $inc: { playCount: 1 } },
			{ returnDocument: "after" }, // Keeps Mongoose happy and clears the warning log
		);

		return res.status(200).json({
			success: true,
			data: { streamUrl, expiresIn: STREAM_URL_TTL },
		});
	} catch (err) {
		console.error("[Track] streamTrack:", err);
		return res
			.status(500)
			.json({ success: false, message: "Internal server error" });
	}
};

module.exports = { streamTrack };
