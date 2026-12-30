const Track = require("../models/track.model");
const User = require("../models/user.model");
const {
	sanitizeTrackData,
	sanitizeUserSearchResult,
} = require("./dto.service");
const { sanitizeTracksWithStream } = require("./media.service");

const FILTERS = ["all", "tracks", "artists", "genres"];
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// exact = 0, starts-with = 1, contains = 2 (lower is better)
const rank = (text, q) => {
	const t = String(text ?? "").toLowerCase();
	if (t === q) return 0;
	if (t.startsWith(q)) return 1;
	return 2;
};

const searchTracks = async (regex, q, byGenre) => {
	const match = byGenre
		? { genre: regex }
		: {
				$or: [
					{ title: regex },
					{ artist: regex },
					{ artists: regex },
					{ album: regex },
					{ genre: regex },
				],
			};

	const docs = await Track.find({ ...match, visibility: "public" })
		.select(
			"uuid title artist artists album genre duration cover user playCount createdAt storage.key hasAudio visibility",
		)
		.sort({ playCount: -1, createdAt: -1 })
		.limit(40)
		.populate("user", "uuid username")
		.populate("cover", "storage")
		.lean();

	return sanitizeTrackData(
		docs
			.sort((a, b) => rank(a.title, q) - rank(b.title, q)) // stable: keeps playCount order inside a rank
			.slice(0, 10),
	);
};

const searchArtists = async (regex, q) => {
	const docs = await User.find({
		$or: [{ username: regex }, { firstName: regex }, { lastName: regex }],
	})
		.select("uuid username firstName lastName avatar")
		.limit(30)
		.populate("avatar", "storage")
		.lean();

	return sanitizeUserSearchResult(
		docs
			.map((u) => ({
				...u,
				displayName:
					`${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.username,
			}))
			.sort((a, b) => rank(a.username, q) - rank(b.username, q))
			.slice(0, 8),
	);
};

const getGlobalSearch = async (query, filter = "all") => {
	if (!FILTERS.includes(filter)) filter = "all";
	const q = String(query).trim().toLowerCase();
	const regex = new RegExp(escapeRegex(q), "i");

	const [tracks, artists] = await Promise.all([
		filter === "all" || filter === "tracks" || filter === "genres"
			? searchTracks(regex, q, filter === "genres")
			: [],
		filter === "all" || filter === "artists" ? searchArtists(regex, q) : [],
	]);

	// Top result: exact username wins, else best track, else best artist
	let topResult = null;
	if (artists[0]?.username?.toLowerCase() === q)
		topResult = { ...artists[0], type: "Artist" };
	else if (tracks[0]) topResult = { ...tracks[0], type: "Track" };
	else if (artists[0]) topResult = { ...artists[0], type: "Artist" };

	return { topResult, tracks, artists, query: String(query).trim() };
};

module.exports = { getGlobalSearch };
