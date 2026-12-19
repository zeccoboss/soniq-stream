const { getGlobalSearch } = require("../../services/search.service");
const { fetchSuggestions } = require("../../services/autocomplete.service");

// ?q=a&q=b makes q an array; treat anything that isn't a plain string as empty
const cleanQ = (v) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

const searchAll = async (req, res) => {
	try {
		const q = cleanQ(req.query.q);
		if (!q)
			return res
				.status(400)
				.json({ success: false, message: "Query required" });

		const filter =
			typeof req.query.filter === "string" ? req.query.filter : "all";
		const results = await getGlobalSearch(q, filter);
		const empty = !results.tracks.length && !results.artists.length;

		res.json({
			success: true,
			state: empty ? "no-results" : "results",
			data: results,
		});
	} catch (error) {
		console.error("[search]", error);
		res.status(500).json({ success: false, message: "Search failed" });
	}
};

const getSuggestions = async (req, res) => {
	try {
		const q = cleanQ(req.query.q);
		if (q.length < 2) return res.json({ success: true, data: [] });
		res.json({ success: true, data: await fetchSuggestions(q) });
	} catch (error) {
		console.error("[suggestions]", error);
		res.status(500).json({ success: false, message: "Suggestions failed" });
	}
};

module.exports = { searchAll, getSuggestions };
