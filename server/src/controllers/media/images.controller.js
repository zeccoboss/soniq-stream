const sharp = require("sharp");
const { v4: uuidV4 } = require("uuid");

const ImageModel = require("../../models/image.model");
const UserModel = require("../../models/user.model");
const {
	storeImage,
	deleteObject,
	BUCKETS,
} = require("../../services/s3.service");

const VALID_TYPES = ["avatar", "banner"];
const USER_IMAGE_FIELD = { avatar: "avatar", banner: "banner" };

// Output sizes. "cover" crops to fill, so dimensions are exact.
const IMAGE_SPECS = {
	avatar: { width: 512, height: 512 },
	banner: { width: 1500, height: 500 },
};

/** Auto-rotate, crop, re-encode as WebP. Re-encoding also strips EXIF/GPS. */
const processImage = async (file, type) => {
	const { width, height } = IMAGE_SPECS[type];
	const buffer = await sharp(file.buffer)
		.rotate()
		.resize(width, height, { fit: "cover", position: "centre" })
		.webp({ quality: 85 })
		.toBuffer();

	return {
		...file,
		buffer,
		size: buffer.length,
		mimetype: "image/webp",
		originalname: `${type}.webp`,
	};
};

/** Delete an image record from S3 + DB. Silent on failure. */
const cleanupOldImage = async (imageId) => {
	if (!imageId) return;
	try {
		const image = await ImageModel.findById(imageId);
		if (!image) return;

		await deleteObject({ bucket: BUCKETS.images, key: image.storage.key });
		await ImageModel.findByIdAndDelete(imageId);
	} catch (err) {
		console.error("[Images] Cleanup of old image failed:", err);
	}
};

// ── PATCH /images  (multipart: type = avatar|banner, image = file) ──
async function updateImage(req, res) {
	const { type } = req.body;
	const file = req.file;
	const userId = req.user._id;

	if (!VALID_TYPES.includes(type)) {
		return res.status(400).json({
			success: false,
			message: `Invalid type. Must be one of: ${VALID_TYPES.join(", ")}`,
		});
	}
	if (!file) {
		return res
			.status(400)
			.json({ success: false, message: "No image file provided" });
	}

	let processed;
	try {
		processed = await processImage(file, type);
	} catch (_err) {
		return res
			.status(422)
			.json({ success: false, message: "Invalid or corrupt image" });
	}

	try {
		const meta = await sharp(processed.buffer).metadata();

		// uuid in the name, never the Mongo _id: this ends up in a public URL
		const uuid = uuidV4();
		const uniqueName = `${type}-${req.user.uuid}-${uuid}`;

		const storedImage = await storeImage(processed, uniqueName, type);
		if (!storedImage) {
			return res.status(500).json({
				success: false,
				message: "Image upload to storage failed",
			});
		}

		const user = await UserModel.findById(userId).select(
			USER_IMAGE_FIELD[type],
		);
		if (!user) {
			return res
				.status(404)
				.json({ success: false, message: "User not found" });
		}
		const oldImageId = user[USER_IMAGE_FIELD[type]] ?? null;

		const newImage = await ImageModel.create({
			uuid,
			name: uniqueName,
			user: userId,
			category: type,
			format: processed.mimetype,
			size: processed.size,
			dimensions: { width: meta.width, height: meta.height },
			storage: storedImage,
		});

		await UserModel.updateOne(
			{ _id: userId },
			{ $set: { [USER_IMAGE_FIELD[type]]: newImage._id } },
		);

		// Only delete the old one after the new one is safely saved
		await cleanupOldImage(oldImageId);

		return res.status(200).json({
			success: true,
			message: `${type.charAt(0).toUpperCase() + type.slice(1)} updated`,
			data: {
				uuid: newImage.uuid,
				type,
				url: newImage.url, // virtual
				dimensions: newImage.dimensions,
			},
		});
	} catch (err) {
		console.error("[Images] updateImage:", err);
		return res
			.status(500)
			.json({ success: false, message: "Internal server error" });
	}
}

// ── DELETE /images/:type ──
async function removeImage(req, res) {
	const { type } = req.params;
	if (!VALID_TYPES.includes(type)) {
		return res.status(400).json({
			success: false,
			message: `Invalid type. Must be one of: ${VALID_TYPES.join(", ")}`,
		});
	}

	try {
		const field = USER_IMAGE_FIELD[type];
		const user = await UserModel.findById(req.user._id).select(field);
		if (!user) {
			return res
				.status(404)
				.json({ success: false, message: "User not found" });
		}

		const oldImageId = user[field] ?? null;
		await UserModel.updateOne({ _id: user._id }, { $set: { [field]: null } });
		await cleanupOldImage(oldImageId);

		return res
			.status(200)
			.json({ success: true, message: `${type} removed` });
	} catch (err) {
		console.error("[Images] removeImage:", err);
		return res
			.status(500)
			.json({ success: false, message: "Internal server error" });
	}
}

module.exports = { updateImage, removeImage };
