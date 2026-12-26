const { z } = require("zod");
const {
	THEMES,
	TRACK_QUALITIES,
	LANGUAGES,
	REGIONS,
	VISIBILITY,
} = require("../config/settings.config");

const notEmpty = (data) => Object.keys(data).length > 0;

const passwordRule = z
	.string()
	.min(8, "Password must be at least 8 characters")
	.max(72, "Password must be at most 72 characters") // bcrypt ignores bytes past 72
	.regex(/[A-Z]/, "Must contain an uppercase letter")
	.regex(/[0-9]/, "Must contain a number");

// ── PUT /users/me ─────────────────────────────────────
const updateUserSchema = z
	.object({
		username: z
			.string()
			.trim()
			.min(3, "Username must be at least 3 characters")
			.max(30, "Username must be at most 30 characters")
			.regex(/^[a-zA-Z0-9_]+$/, "Letters, numbers and underscores only"),
		firstName: z.string().trim().min(1, "First name is required").max(50),
		lastName: z.string().trim().min(1, "Last name is required").max(50),
		bio: z.string().trim().max(300, "Bio must be under 300 characters"),
		genres: z
			.array(z.string().trim().min(1).max(30))
			.max(5, "Pick up to 5 genres")
			.transform((list) => [...new Set(list)]), // drop duplicates
	})
	.partial()
	.strict()
	.refine(notEmpty, { message: "At least one field must be provided" });

// ── POST /users (admin) ───────────────────────────────
const createUserSchema = z.object({
	fullname: z.string().min(2).max(100),
	username: z
		.string()
		.min(3)
		.max(30)
		.regex(/^[a-zA-Z0-9_]+$/),
	email: z.string().email(),
	password: passwordRule,
});

// ── PATCH /me/settings ────────────────────────────────
const updateSettingsSchema = z
	.object({
		theme: z.enum(THEMES),
		preferredTrackQuality: z.enum(TRACK_QUALITIES),
		equalizerEnabled: z.boolean(),
		language: z.enum(LANGUAGES),
		region: z.enum(REGIONS),
		visibility: z.enum(VISIBILITY),
		privacy: z
			.object({
				showProfilePicture: z.boolean(),
				showRecentPlays: z.boolean(),
				showPlaylists: z.boolean(),
				showListeningActivity: z.boolean(),
				showFollowers: z.boolean(),
				showLikes: z.boolean(),
			})
			.partial()
			.strict(),
		notifications: z
			.object({
				email: z.boolean(),
				push: z.boolean(),
				followers: z.boolean(),
				uploads: z.boolean(),
				likes: z.boolean(),
			})
			.partial()
			.strict(),
	})
	.partial()
	.strict()
	.refine(notEmpty, { message: "At least one setting must be provided" });

// ── POST /auth/change-password ────────────────────────
const changePasswordSchema = z
	.object({
		currentPassword: z.string().min(1, "Current password is required"),
		newPassword: passwordRule,
	})
	.strict()
	.refine((d) => d.currentPassword !== d.newPassword, {
		message: "New password must be different from the current one",
		path: ["newPassword"],
	});

const updateMeSchema = z
	.object({
		username: z
			.string()
			.trim()
			.min(3, "Username must be at least 3 characters")
			.max(30, "Username must be 30 characters or fewer")
			.regex(/^[a-zA-Z0-9_]+$/, "Use letters, numbers and underscores only")
			.optional(),
		firstName: z.string().trim().max(50, "First name is too long").optional(),
		lastName: z.string().trim().max(50, "Last name is too long").optional(),
		bio: z
			.string()
			.trim()
			.max(300, "Bio must be 300 characters or fewer")
			.optional(),
	})
	.refine((v) => Object.keys(v).length > 0, {
		message: "Nothing to update",
	});

const validateUpdateMe = (req, res, next) => {
	const result = updateMeSchema.safeParse(req.body ?? {});
	if (!result.success) {
		const errors = result.error.issues.map((e) => ({
			field: e.path[0] ?? "form",
			message: e.message,
		}));
		return res.status(400).json({
			success: false,
			message: errors[0].message,
			errors,
		});
	}
	req.body = result.data; // trimmed, unknown keys dropped
	next();
};

module.exports = {
	updateUserSchema,
	createUserSchema,
	updateSettingsSchema,
	changePasswordSchema,
	validateUpdateMe,
};
