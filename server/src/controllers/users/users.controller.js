const bcrypt = require("bcrypt");
const { v4: uuidV4 } = require("uuid");
const UserModel = require("../../models/user.model");
const { rolesList } = require("../../config/roles-list.config");
const {
	getPublicProfile,
} = require("../../services/feeds/profile-feed.service");
const { searchUsersByUsername } = require("../../services/user.service");
const {
	sanitizePublicProfile,
	sanitizeUserSearchResult,
	sanitizeUserData,
} = require("../../services/dto.service");
const { removeUser } = require("../../services/user/remove-user.service");

const SENSITIVE_FIELDS =
	"-password -refreshToken -verificationToken -verificationTokenExpiry -passwordVerificationToken -passwordVerificationTokenExpiry -lastPasswordVerificationSentAt -lastUserVerificationSentAt";

// ── GET /users ─────────────────────────────────────────────────────────────────
const getAllUsers = async (req, res) => {
	try {
		const {
			page = 1,
			limit = 20,
			verified,
			search,
			sortBy = "createdAt",
			order = "desc",
		} = req.query;

		const pageNum = Math.max(1, parseInt(page));
		const limitNum = Math.min(100, Math.max(1, parseInt(limit)));
		const skip = (pageNum - 1) * limitNum;

		const filter = {};
		if (verified !== undefined) filter.verified = verified === "true";
		if (search) {
			const regex = { $regex: search, $options: "i" };
			filter.$or = [
				{ username: regex },
				{ email: regex },
				{ fullname: regex },
			];
		}

		const SORTABLE = ["createdAt", "username", "email"];
		const sortField = SORTABLE.includes(sortBy) ? sortBy : "createdAt";
		const sortOrder = order === "asc" ? 1 : -1;

		const [users, total] = await Promise.all([
			UserModel.find(filter)
				.sort({ [sortField]: sortOrder })
				.skip(skip)
				.limit(limitNum),
			UserModel.countDocuments(filter),
		]);

		const totalPages = Math.ceil(total / limitNum);

		return res.status(200).json({
			success: true,
			data: sanitizeUserData(users), // Sanitize sensitive fields before sending to client
			pagination: {
				total,
				totalPages,
				currentPage: pageNum,
				limit: limitNum,
				hasNextPage: pageNum < totalPages,
				hasPrevPage: pageNum > 1,
			},
		});
	} catch (err) {
		console.error("[Users] getAllUsers:", err);
		res.status(500).json({
			success: false,
			message: "Internal server error",
		});
	}
};

// ── GET /users/:uuid ───────────────────────────────────────────────────────────
const getUser = async (req, res) => {
	try {
		const { uuid } = req.params;
		// Fixed: req.user may be undefined for guests — use optional-jwt.middleware on this route
		const isOwner = req.user?.uuid === uuid;
		const isAdmin = req.user?.roles?.includes(rolesList.Admin);

		const user = await UserModel.findOne({ uuid });

		if (!user) {
			return res
				.status(404)
				.json({ success: false, message: "User not found" });
		}

		if (!isOwner && !isAdmin) {
			return res.status(200).json({
				success: true,
				data: {
					uuid: user.uuid,
					username: user.username,
					fullname: user.fullname,
					bio: user.bio,
					avatar: user.avatar,
					banner: user.banner,
				},
			});
		}

		return res
			.status(200)
			.json({ success: true, data: sanitizeUserData(user) });
	} catch (err) {
		console.error("[Users] getUser:", err);
		res.status(500).json({
			success: false,
			message: "Internal server error",
		});
	}
};

// GET /users/:identifier/profile — exact lookup, single result or 404
const getUserProfile = async (req, res) => {
	try {
		const { identifier } = req.query;
		// console.log("[UsersController] getUserProfile:", req.user);
		const viewerId = req.user?._id ?? null; // populated only if optionalJWT ran and found a valid token
		const profileData = await getPublicProfile(identifier, viewerId);

		res.json({ success: true, data: sanitizePublicProfile(profileData) });
	} catch (error) {
		res.status(error.status || 404).json({
			success: false,
			message: error.message,
		});
	}
};

// GET /users/search?q=johnny — partial match, always an array
const searchUsers = async (req, res) => {
	try {
		const { q, limit } = req.query;
		const results = await searchUsersByUsername({ q, limit });
		res.json({
			success: true,
			count: results.length,
			data: sanitizeUserSearchResult(results),
		});
	} catch (error) {
		res.status(500).json({ success: false, message: "Search failed" });
	}
};

// ── POST /users ────────────────────────────────────────────────────────────────
const createUser = async (req, res) => {
	try {
		const {
			firstName,
			lastName,
			username,
			email,
			password,
			dob,
			gender,
			country,
			genres,
			termsAccepted,
		} = req.body;

		const existingEmail = await UserModel.findOne({ email });
		if (existingEmail) {
			return res
				.status(409)
				.json({ success: false, message: "Email already exists" });
		}

		const user = await UserModel.create({
			uuid: uuidV4(),
			firstName,
			lastName,
			username,
			email,
			password: await bcrypt.hash(password, 10),
			roles: [rolesList.User],
			verified: true,
			authProviders: ["local"],
			dob,
			gender,
			country,
			genres,
			termsAccepted,
			avatar: null,
			banner: null, // Fixed: schema uses 'banner', not 'cover'
		});

		return res.status(201).json({
			success: true,
			message: "User created successfully",
			data: { uuid: user.uuid, username: user.username, email: user.email },
		});
	} catch (err) {
		console.error("[Users] createUser:", err);
		res.status(500).json({
			success: false,
			message: "Internal server error",
		});
	}
};

// ── PUT /users/me ──────────────────────────────────────────────────────────────
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const updateUser = async (req, res) => {
	try {
		const { username, firstName, lastName, bio, genres } = req.body;

		const userId = req.user._id;

		if (username) {
			// $ne excludes the caller, so changing only the casing of your own name is fine
			const taken = await UserModel.exists({
				username: new RegExp(`^${escapeRegex(username)}$`, "i"),
				_id: { $ne: userId },
			});
			if (taken) {
				return res.status(409).json({
					success: false,
					message: "Username is already taken",
					errors: [
						{ field: "username", message: "Username is already taken" },
					],
				});
			}
		}

		const updates = {};
		if (username !== undefined) updates.username = username;
		// empty name means "clear it"
		if (firstName !== undefined)
			updates.firstName = firstName === "" ? null : firstName;
		if (lastName !== undefined)
			updates.lastName = lastName === "" ? null : lastName;
		if (bio !== undefined) updates.bio = bio === "" ? null : bio;
		if (genres !== undefined) updates.genres = genres;

		const user = await UserModel.findByIdAndUpdate(
			userId,
			{ $set: updates },
			{ returnDocument: "after", runValidators: true },
		);
		if (!user) {
			return res
				.status(404)
				.json({ success: false, message: "User not found" });
		}

		return res.status(200).json({
			success: true,
			message: "Profile updated",
			data: {
				uuid: user.uuid,
				username: user.username,
				firstName: user.firstName,
				lastName: user.lastName,
				fullname: user.fullname,
				bio: user.bio,
				genres: user.genres,
			},
		});
	} catch (err) {
		if (err?.code === 11000) {
			return res
				.status(409)
				.json({ success: false, message: "Username is already taken" });
		}
		console.error("[Users] updateUser:", err);

		if (err?.name === "ValidationError") {
			return res.status(400).json({ success: false, message: err.message });
		}

		res.status(500).json({
			success: false,
			message: "Internal server error",
		});
	}
};

// ── DELETE /users/:uuid ────────────────────────────────────────────────────────
// ── DELETE /users/:uuid ────────────────────────────────────────────────────────
// ── DELETE /users/:uuid ────────────────────────────────────────────────────────
const deleteUser = async (req, res) => {
	try {
		const { uuid } = req.params;
		const isAdmin = req.user.roles?.includes(rolesList.Admin);
		const isOwner = req.user.uuid === uuid;

		if (!isAdmin && !isOwner) {
			return res.status(403).json({ success: false, message: "Forbidden" });
		}

		const user = await UserModel.findOne({ uuid }).select(
			"_id roles username",
		);
		if (!user) {
			return res
				.status(404)
				.json({ success: false, message: "User not found" });
		}

		// Self-deletion needs the owner's password. Admins deleting someone else are
		// already JWT + role gated. OAuth accounts have no usable password (random hash).
		if (isOwner) {
			const actor = await UserModel.findById(req.user._id).select(
				"password authProviders",
			);
			const isOAuthOnly = (actor?.authProviders?.length ?? 0) > 0;

			if (!isOAuthOnly) {
				const { password } = req.body ?? {};
				const passwordMatches =
					typeof password === "string" &&
					actor?.password &&
					(await bcrypt.compare(password, actor.password));
				if (!passwordMatches) {
					return res
						.status(401)
						.json({ success: false, message: "Incorrect password" });
				}
			}
		}

		// Admin accounts: only the owner can delete themselves, and never the last admin
		if (user.roles.includes(rolesList.Admin)) {
			if (!isOwner) {
				return res.status(403).json({
					success: false,
					message: "Demote this admin before deleting their account",
				});
			}
			const adminCount = await UserModel.countDocuments({
				roles: rolesList.Admin,
			});
			if (adminCount <= 1) {
				return res.status(400).json({
					success: false,
					message: "Cannot delete the last admin",
				});
			}
		}

		await removeUser(user);
		console.log(`[Users] ${req.user.uuid} deleted account ${uuid}`);

		return res
			.status(200)
			.json({ success: true, message: "User deleted successfully" });
	} catch (err) {
		console.error("[Users] deleteUser:", err);
		res.status(500).json({
			success: false,
			message: "Internal server error",
		});
	}
};

module.exports = {
	searchUsers,
	getAllUsers,
	getUser,
	getUserProfile,
	createUser,
	updateUser,
	deleteUser,
};
