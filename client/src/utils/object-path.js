const isPlainObject = (v) => v && typeof v === "object" && !Array.isArray(v);

/** getPath({ privacy: { showLikes: true } }, "privacy.showLikes") -> true */
export const getPath = (obj, path, fallback) => {
	const value = path
		.split(".")
		.reduce((o, key) => (o == null ? undefined : o[key]), obj);
	return value === undefined ? fallback : value;
};

/** buildPatch("privacy.showLikes", true) -> { privacy: { showLikes: true } } */
export const buildPatch = (path, value) =>
	path.split(".").reduceRight((acc, key) => ({ [key]: acc }), value);

/** Deep merge: plain objects merge, everything else is replaced. */
export const deepMerge = (target = {}, source = {}) => {
	const out = { ...target };
	for (const [key, value] of Object.entries(source)) {
		out[key] =
			isPlainObject(value) && isPlainObject(out[key])
				? deepMerge(out[key], value)
				: value;
	}
	return out;
};
