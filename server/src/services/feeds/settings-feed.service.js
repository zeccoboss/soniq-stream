const User = require("../../models/user.model");
const Settings = require("../../models/settings.model");
const {
	THEMES,
	TRACK_QUALITIES,
	LANGUAGES,
	REGIONS,
	VISIBILITY,
} = require("../../config/settings.config");

// Old documents stored display names; map them to codes on the way out.
const LEGACY_REGION = {
	Nigeria: "NG",
	Ghana: "GH",
	Kenya: "KE",
	"South Africa": "ZA",
	"United Kingdom": "GB",
	"United States": "US",
};
const LEGACY_LANGUAGE = {
	English: "en",
	Yoruba: "yo",
	Igbo: "ig",
	Hausa: "ha",
	Pidgin: "pcm",
};

const pick = (value, allowed, fallback) =>
	allowed.includes(value) ? value : fallback;

/** Public shape of settings. Never leaks _id or the user ref. */
const toSettingsDTO = (doc) => {
	if (!doc) return null;
	const s = typeof doc.toObject === "function" ? doc.toObject() : doc;
	const p = s.privacy ?? {};
	const n = s.notifications ?? {};

	return {
		uuid: s.uuid,
		theme: pick(s.theme, THEMES, "system"),
		accentColor: s.accentColor,
		preferredTrackQuality: pick(
			s.preferredTrackQuality,
			TRACK_QUALITIES,
			"auto",
		),
		equalizerEnabled: s.equalizerEnabled ?? false,
		language: pick(
			LEGACY_LANGUAGE[s.language] ?? s.language,
			LANGUAGES,
			"en",
		),
		region: pick(LEGACY_REGION[s.region] ?? s.region, REGIONS, "NG"),
		visibility: pick(s.visibility, VISIBILITY, "public"),
		privacy: {
			showProfilePicture: p.showProfilePicture ?? true,
			showRecentPlays: p.showRecentPlays ?? true,
			showPlaylists: p.showPlaylists ?? true,
			showListeningActivity: p.showListeningActivity ?? true,
			showFollowers: p.showFollowers ?? true,
			showLikes: p.showLikes ?? false,
		},
		notifications: {
			email: n.email ?? true,
			push: n.push ?? true,
			followers: n.followers ?? true,
			uploads: n.uploads ?? true,
			likes: n.likes ?? false,
		},
	};
};

/** { privacy: { showLikes: true } } -> { "privacy.showLikes": true } */
const flattenObject = (obj, prefix = "") =>
	Object.keys(obj).reduce((acc, k) => {
		const key = prefix ? `${prefix}.${k}` : k;
		const v = obj[k];
		if (
			v &&
			typeof v === "object" &&
			!Array.isArray(v) &&
			!(v instanceof Date)
		) {
			Object.assign(acc, flattenObject(v, key));
		} else {
			acc[key] = v;
		}
		return acc;
	}, {});

const httpError = (status, message) => {
	const err = new Error(message);
	err.status = status;
	return err;
};

/** Finds the user's settings doc, creating and linking it if missing. */
const getOrCreateSettings = async (userId) => {
	const user = await User.findById(userId).select("settings");
	if (!user) throw httpError(404, "User not found");

	const settings = await Settings.findOneAndUpdate(
		user.settings ? { _id: user.settings } : { user: userId },
		{ $setOnInsert: { user: userId } },
		{ upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
	);

	if (!user.settings || !user.settings.equals(settings._id)) {
		await User.updateOne(
			{ _id: userId },
			{ $set: { settings: settings._id } },
		);
	}
	return settings;
};

const getSettingsFeed = async (userId) =>
	toSettingsDTO(await getOrCreateSettings(userId));

const updateSettingsFeed = async (userId, patch) => {
	const settings = await getOrCreateSettings(userId);
	const flat = flattenObject(patch);

	if (!Object.keys(flat).length) return toSettingsDTO(settings);

	const updated = await Settings.findByIdAndUpdate(
		settings._id,
		{ $set: flat },
		{ returnDocument: "after", runValidators: true },
	);
	return toSettingsDTO(updated);
};

module.exports = { getSettingsFeed, updateSettingsFeed, toSettingsDTO };
