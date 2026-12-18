// One source of truth for allowed setting values.
// The model, the validator and the DTO all import from here.
const THEMES = ["light", "dark", "system"];
const TRACK_QUALITIES = ["auto", "low", "normal", "high"];
const LANGUAGES = ["en", "yo", "ig", "ha", "pcm"];
const REGIONS = ["NG", "GH", "KE", "ZA", "GB", "US"];
const VISIBILITY = ["public", "followers", "private"];

module.exports = { THEMES, TRACK_QUALITIES, LANGUAGES, REGIONS, VISIBILITY };
