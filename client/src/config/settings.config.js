// Mirrors server/src/config/settings.config.js and the Settings model defaults.
export const DEFAULT_SETTINGS = {
	theme: "dark",
	preferredTrackQuality: "auto",
	equalizerEnabled: false,
	language: "en",
	region: "NG",
	visibility: "public",
	privacy: {
		showProfilePicture: true,
		showRecentPlays: true,
		showPlaylists: true,
		showListeningActivity: true,
		showFollowers: true,
		showLikes: false,
	},
	notifications: {
		email: true,
		push: true,
		followers: true,
		uploads: true,
		likes: false,
	},
};

export const SETTINGS_READY = {
	audio: false,
	language: false,
	listeningActivity: false,
	likedTracks: false,
};

export const SETTING_OPTIONS = {
	visibility: [
		["public", "Public"],
		["followers", "Followers only"],
		["private", "Private"],
	],
	preferredTrackQuality: [
		["auto", "Auto (recommended)"],
		["low", "Low — 96 kbps"],
		["normal", "Normal — 160 kbps"],
		["high", "High — 320 kbps"],
	],
	language: [
		["en", "English"],
		["yo", "Yoruba"],
		["ig", "Igbo"],
		["ha", "Hausa"],
		["pcm", "Pidgin"],
	],
	region: [
		["NG", "Nigeria"],
		["GH", "Ghana"],
		["KE", "Kenya"],
		["ZA", "South Africa"],
		["GB", "United Kingdom"],
		["US", "United States"],
	],
};
