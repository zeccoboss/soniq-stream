const mongoose = require("mongoose");
const { Schema } = mongoose;
const { v4: uuidV4 } = require("uuid");
const {
	THEMES,
	TRACK_QUALITIES,
	LANGUAGES,
	REGIONS,
	VISIBILITY,
} = require("../config/settings.config");

const SettingsSchema = new Schema(
	{
		user: {
			ref: "User",
			required: true,
			index: true,
			type: Schema.Types.ObjectId,
		},
		uuid: {
			type: String,
			required: true,
			unique: true,
			default: () => uuidV4(),
		},

		// ── Appearance ──
		theme: {
			type: String,
			enum: THEMES,
			default: "system",
			lowercase: true,
		},
		accentColor: { type: String, default: "#1DB954" },

		// ── Audio ──
		preferredTrackQuality: {
			type: String,
			enum: TRACK_QUALITIES,
			default: "auto",
		},
		preferredVideoQuality: {
			type: String,
			enum: TRACK_QUALITIES,
			default: "auto",
		},
		equalizerEnabled: { type: Boolean, default: false }, // NEW

		// ── Localization (codes, not display names) ──
		region: { type: String, enum: REGIONS, default: "NG" },
		language: { type: String, enum: LANGUAGES, default: "en" },

		// ── Privacy ──
		visibility: { type: String, enum: VISIBILITY, default: "public" },
		privacy: {
			showProfilePicture: { type: Boolean, default: true },
			showRecentPlays: { type: Boolean, default: true },
			showPlaylists: { type: Boolean, default: true },
			showListeningActivity: { type: Boolean, default: true },
			showFollowers: { type: Boolean, default: true }, // NEW
			showLikes: { type: Boolean, default: false }, // NEW
		},

		// ── Social & Notifications ──
		socialLinks: {
			instagram: { type: String, default: "" },
			x: { type: String, default: "" },
			website: { type: String, default: "" },
		},
		notifications: {
			email: { type: Boolean, default: true },
			push: { type: Boolean, default: true },
			followers: { type: Boolean, default: true }, // NEW
			uploads: { type: Boolean, default: true }, // NEW
			likes: { type: Boolean, default: false }, // NEW
		},
	},
	{ timestamps: true },
);

module.exports = mongoose.model("Settings", SettingsSchema);
