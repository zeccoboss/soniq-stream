const STREAM_URL_TTL_MS = 5 * 60 * 1000;
const STREAM_CACHE_MAX = 20;
const STREAM_URL_EXPIRY_BUFFER_MS = 30_000;

// S3 presigned URLs include their signing time and lifetime in the query.
// Feed payloads can sit in memory before playback, so cache age alone is not
// enough to tell whether one is still usable.
const getSignedUrlExpiry = (value) => {
	if (!value) return null;
	try {
		const params = new URL(value).searchParams;
		const getParam = (name) =>
			params.get(name) ?? params.get(name.toLowerCase());
		const signedAt = getParam("X-Amz-Date");
		const expiresIn = Number(getParam("X-Amz-Expires"));
		if (!signedAt || !Number.isFinite(expiresIn)) return null;

		const match = signedAt.match(
			/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,
		);
		if (!match) return null;
		const [, year, month, day, hour, minute, second] = match;
		return (
			Date.UTC(year, month - 1, day, hour, minute, second) + expiresIn * 1000
		);
	} catch {
		return null;
	}
};

export const isSignedUrlUsable = (url) => {
	const expiresAt = getSignedUrlExpiry(url);
	return (
		expiresAt === null || expiresAt - Date.now() > STREAM_URL_EXPIRY_BUFFER_MS
	);
};

export const getTrackStreamUrl = (track) => {
	const stream = track?.media?.stream;
	const url = typeof stream === "string" ? stream : stream?.url;
	return typeof url === "string" && isSignedUrlUsable(url) ? url : null;
};

export class StreamCache {
	#entries = new Map();
	#warmAudio = null;

	get(uuid) {
		const entry = this.#entries.get(uuid);
		if (!entry) return null;
		if (
			Date.now() - entry.ts > STREAM_URL_TTL_MS ||
			!isSignedUrlUsable(entry.url)
		) {
			this.#entries.delete(uuid);
			return null;
		}
		return entry.url;
	}

	set(uuid, url) {
		this.#entries.set(uuid, { url, ts: Date.now() });
		while (this.#entries.size > STREAM_CACHE_MAX) {
			this.#entries.delete(this.#entries.keys().next().value);
		}
	}

	delete(uuid) {
		this.#entries.delete(uuid);
	}

	warm(url) {
		try {
			if (navigator.connection?.saveData) return;
			if (!this.#warmAudio) this.#warmAudio = new Audio();
			if (this.#warmAudio.getAttribute("src") === url) return;
			this.#warmAudio.preload = "metadata";
			this.#warmAudio.src = url;
		} catch {}
	}

	clearWarm() {
		try {
			if (!this.#warmAudio) return;
			this.#warmAudio.removeAttribute("src");
			this.#warmAudio.load();
		} catch {
			/* non-critical */
		}
	}
}
