const router = require("express").Router();
const multer = require("multer");
const verifyJWT = require("../../middlewares/verify-jwt.middleware");
const {
	updateImage,
	removeImage,
} = require("../../controllers/media/images.controller");

// Memory storage, 5 MB cap, raster formats only (no SVG: it can carry scripts)
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const upload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: 5 * 1024 * 1024 },
	fileFilter: (_req, file, cb) => {
		if (!ALLOWED_TYPES.has(file.mimetype)) {
			return cb(new Error("Only JPEG, PNG or WebP images are allowed"));
		}
		cb(null, true);
	},
});

router.patch("/", verifyJWT, upload.single("image"), updateImage);
router.delete("/:type", verifyJWT, removeImage);

// Multer errors (LIMIT_FILE_SIZE) and fileFilter rejections. Keep after the routes.
router.use((err, _req, res, next) => {
	if (err) {
		return res.status(400).json({ success: false, message: err.message });
	}
	next();
});

module.exports = router;
