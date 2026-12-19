// Control id (without the "-mob" suffix) -> where it lives in the settings doc.
// Render reads from it, events write through it. Nothing else knows the paths.
export const SETTING_FIELDS = {
	"settings-toggle-activity": {
		path: "privacy.showListeningActivity",
		type: "toggle",
		label: "Listening activity",
	},
	"settings-toggle-followers": {
		path: "privacy.showFollowers",
		type: "toggle",
		label: "Follower count",
	},
	"settings-toggle-likes": {
		path: "privacy.showLikes",
		type: "toggle",
		label: "Liked tracks visibility",
	},
	"settings-notif-followers": {
		path: "notifications.followers",
		type: "toggle",
		label: "Follower notifications",
	},
	"settings-notif-upload": {
		path: "notifications.uploads",
		type: "toggle",
		label: "Upload notifications",
	},
	"settings-notif-likes": {
		path: "notifications.likes",
		type: "toggle",
		label: "Like notifications",
	},
	"settings-toggle-eq": {
		path: "equalizerEnabled",
		type: "toggle",
		label: "Equalizer",
	},
	"settings-privacy-visibility": {
		path: "visibility",
		type: "select",
		label: "Profile visibility",
	},
	"settings-track-quality": {
		path: "preferredTrackQuality",
		type: "select",
		label: "Audio quality",
	},
	"settings-language": { path: "language", type: "select", label: "Language" },
	"settings-region": { path: "region", type: "select", label: "Region" },
};

/** "settings-toggle-eq-mob" -> "settings-toggle-eq" */
export const baseId = (id = "") => id.replace(/-mob$/, "");

export const getField = (id) => SETTING_FIELDS[baseId(id)] ?? null;
