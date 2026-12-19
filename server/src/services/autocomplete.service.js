const TrackModel = require("../models/track.model");
const UserModel = require("../models/user.model");

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const fetchSuggestions = async (query) => {
	const regex = new RegExp(`^${escapeRegex(query)}`, "i"); // prefix match = better autocomplete UX

	const [tracks, artists] = await Promise.all([
		TrackModel.find({ title: regex, visibility: "public" })
			.limit(5)
			.select("title uuid")
			.lean(),
		UserModel.find({ $or: [{ username: regex }, { firstName: regex }] })
			.limit(3)
			.select("username uuid")
			.lean(),
	]);

	return [
		...tracks.map((t) => ({ text: t.title, type: "track", uuid: t.uuid })),
		...artists.map((a) => ({
			text: a.username,
			type: "artist",
			uuid: a.uuid,
		})),
	];
};

module.exports = { fetchSuggestions };
