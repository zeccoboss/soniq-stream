const mongoose = require("mongoose");
const { rolesList } = require("../config/roles-list.config");
const { Schema } = mongoose;

const userSchema = new Schema(
	{
		uuid: {
			type: String,
			required: true,
			unique: true,
			index: true,
		},

		// ── Personal Information ──────────────────────────────

		firstName: {
			type: String,
			required: function () {
				return this.authProviders?.includes("local") ?? true;
			},
			default: null,
			trim: true,
		},

		lastName: {
			type: String,
			required: function () {
				return this.authProviders?.includes("local") ?? true;
			},
			default: null,
			trim: true,
		},

		username: {
			type: String,
			required: true,
			trim: true,
			index: true,
		},

		email: {
			type: String,
			required: true,
			unique: true,
			index: true,
			lowercase: true,
			trim: true,
		},

		password: {
			type: String,
			required: true,
		},

		// ── Registration Information ──────────────────────────

		dob: {
			type: Date,
			required: function () {
				return this.authProviders?.includes("local") ?? true;
			},
			default: null,
		},

		gender: {
			type: String,
			enum: ["male", "female", "other", "prefer-not"],
			required: function () {
				return this.authProviders?.includes("local") ?? true;
			},
			default: null,
		},

		country: {
			type: String,
			required: function () {
				return this.authProviders?.includes("local") ?? true;
			},
			default: null,
			uppercase: true,
			trim: true,
		},

		genres: {
			type: [String],
			default: [],
			validate: {
				validator: (genres) => genres.length <= 5,
				message: "You can select a maximum of 5 genres.",
			},
		},

		termsAccepted: {
			type: Boolean,
			default: false,
			required: function () {
				return this.authProviders?.includes("local") ?? true;
			},
			validate: {
				validator: function (value) {
					return !this.authProviders?.includes("local") || value === true;
				},
				message: "User must accept terms of service.",
			},
		},

		// ── Roles and Account Status ──────────────────────────

		roles: {
			type: [Number],
			default: [rolesList.User],
			required: true,
		},

		bio: {
			type: String,
			default: null,
		},

		verified: {
			type: Boolean,
			default: false,
			index: true,
		},

		refreshTokens: {
			type: [
				new Schema(
					{
						hash: { type: String, required: true },
						device: String,
						createdAt: Date,
						issuedAt: Date,
						prevHash: String,
						prevUntil: Date,
					},
					{ _id: false },
				),
			],
			default: [],
			select: false,
		},

		isActive: {
			type: Boolean,
			default: true,
		},

		// ── Music Player State ────────────────────────────────

		playerState: {
			currentTrack: {
				type: mongoose.Schema.Types.ObjectId,
				ref: "Track",
				default: null,
			},
			progressMs: {
				type: Number,
				default: 0,
			},
			isPlaying: {
				type: Boolean,
				default: false,
			},
			lastUpdated: {
				type: Date,
				default: Date.now,
			},
		},

		// ── Images ────────────────────────────────────────────

		avatar: {
			type: Schema.Types.ObjectId,
			ref: "Image",
		},

		banner: {
			type: Schema.Types.ObjectId,
			ref: "Image",
		},

		// ── Settings ──────────────────────────────────────────

		settings: {
			type: Schema.Types.ObjectId,
			ref: "Settings",
			default: null,
		},

		// ── Authentication Providers ──────────────────────────

		authProviders: {
			type: [String],
			enum: ["local", "google", "github"],
			default: ["local"],
		},

		// ── Relationships ─────────────────────────────────────

		followingId: [
			{
				type: Schema.Types.ObjectId,
				ref: "User",
			},
		],

		followersId: [
			{
				type: Schema.Types.ObjectId,
				ref: "User",
			},
		],

		uploadsTracksId: [
			{
				type: Schema.Types.ObjectId,
				ref: "Track",
			},
		],

		likedTracksIds: [
			{
				type: Schema.Types.ObjectId,
				ref: "Track",
			},
		],

		playlistIds: [
			{
				type: Schema.Types.ObjectId,
				ref: "Playlist",
			},
		],

		savedPlaylistIds: [
			{
				type: Schema.Types.ObjectId,
				ref: "Playlist",
			},
		],

		recentPlaysIds: [
			{
				type: Schema.Types.ObjectId,
				ref: "RecentPlay",
			},
		],

		recentTrackIds: [
			{
				type: Schema.Types.ObjectId,
				ref: "Track",
			},
		],

		recentSearches: {
			type: [String],
			default: [],
		},

		// ── Email Verification ────────────────────────────────

		verificationToken: {
			type: String,
			default: null,
		},

		verificationTokenExpiry: {
			type: Date,
			default: null,
		},

		lastUserVerificationSentAt: {
			type: Date,
			default: null,
		},

		// ── Password Verification ─────────────────────────────

		passwordVerificationToken: {
			type: String,
			default: null,
		},

		passwordVerificationTokenExpiry: {
			type: Date,
			default: null,
		},

		lastPasswordVerificationSentAt: {
			type: Date,
			default: null,
		},
	},
	{
		timestamps: true,

		toJSON: {
			virtuals: true,

			transform: (_doc, ret) => {
				delete ret._id;
				delete ret.__v;
				delete ret.password;
				return ret;
			},
		},
	},
);

// ── Indexes ─────────────────────────────────────────────────

userSchema.index({ likedTracksIds: 1 });

// ── Virtual Properties ──────────────────────────────────────

userSchema.virtual("uploadsCount").get(function () {
	return this.uploadsTracksId?.length || 0;
});

userSchema.virtual("followersCount").get(function () {
	return this.followersId?.length || 0;
});

userSchema.virtual("followingCount").get(function () {
	return this.followingId?.length || 0;
});

userSchema.virtual("likesCount").get(function () {
	return this.likedTracksIds?.length || 0;
});

userSchema.virtual("playlistCount").get(function () {
	return this.playlistIds?.length || 0;
});

userSchema.virtual("recentPlaysCount").get(function () {
	return this.recentPlaysIds?.length || 0;
});

// Full name
userSchema.virtual("fullname").get(function () {
	return [this.firstName, this.lastName].filter(Boolean).join(" ");
});

// Display name
userSchema.virtual("displayName").get(function () {
	return [this.firstName, this.lastName].filter(Boolean).join(" ");
});

// ── Model ───────────────────────────────────────────────────

const UserModel = mongoose.model("User", userSchema);

module.exports = UserModel;
