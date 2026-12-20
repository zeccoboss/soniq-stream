const multer = require("multer");

const AUDIO_TYPES = new Set([
	"audio/mpeg",
	"audio/mp3",
	"audio/wav",
	"audio/x-wav",
	"audio/wave",
	"audio/flac",
	"audio/x-flac",
	"audio/aac",
	"audio/mp4",
	"audio/x-m4a",
	"audio/m4a",
	"audio/ogg",
	"application/ogg",
]);
const AUDIO_EXT = /\.(mp3|wav|flac|aac|m4a|ogg)$/i;

const uploader = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
	fileFilter: (req, file, cb) => {
		// some phones send audio as application/octet-stream, so also accept by extension
		const ok =
			AUDIO_TYPES.has(file.mimetype) ||
			(file.mimetype === "application/octet-stream" &&
				AUDIO_EXT.test(file.originalname));
		if (!ok) {
			return cb(
				new Error(
					"Only audio files are allowed (mp3, wav, flac, aac, m4a, ogg).",
				),
			);
		}
		cb(null, true);
	},
});

module.exports = uploader;
