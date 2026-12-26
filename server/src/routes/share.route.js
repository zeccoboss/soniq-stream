// Link-preview pages. Crawlers (WhatsApp, X, iMessage, Telegram…) don't run JS, so the SPA
// can't give them per-track tags. These routes return a tiny HTML page with Open Graph tags
// and send real browsers straight on to the app.
const router = require("express").Router();
const TrackModel = require("../models/track.model");
const PlaylistModel = require("../models/playlist.model");
const appConfig = require("../config/app.config");

const SITE = "SoniqStream";
const DEFAULT_DESC = "Stream and share Afrobeats, Highlife, Amapiano and more.";
const UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const esc = (value = "") =>
	String(value).replace(
		/[&<>"']/g,
		(c) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[c],
	);

const clip = (text, max) => {
	const t = String(text ?? "")
		.replace(/\s+/g, " ")
		.trim();
	return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

// Cloudinary resizes on the fly: previews want ~600px, not a 5 MB original.
const previewImage = (url) => {
	if (!url) return null;
	if (url.includes("res.cloudinary.com") && url.includes("/upload/"))
		return url.replace(
			"/upload/",
			"/upload/c_fill,w_600,h_600,f_jpg,q_auto/",
		);
	return url;
};

const renderPage = ({
	title,
	description,
	image,
	shareUrl,
	targetUrl,
}) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${SITE}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(targetUrl)}">
<meta property="og:site_name" content="${SITE}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(shareUrl)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<noscript><meta http-equiv="refresh" content="0;url=${esc(targetUrl)}"></noscript>
</head>
<body>
<p><a href="${esc(targetUrl)}">Open in ${SITE}</a></p>
<script>location.replace(${JSON.stringify(targetUrl).replace(/</g, "\\u003c")});</script>
</body>
</html>`;

const send = (res, html, cacheSeconds = 300) => {
	res.set({
		"Content-Type": "text/html; charset=utf-8",
		"Cache-Control": `public, max-age=${cacheSeconds}`,
		"X-Content-Type-Options": "nosniff",
	});
	res.send(html);
};

// Used for missing/private items and errors: never reveals whether something exists.
const genericPage = (client, shareUrl, targetUrl) =>
	renderPage({
		title: SITE,
		description: DEFAULT_DESC,
		image: `${client}/preview.png`,
		shareUrl,
		targetUrl,
	});

// ── GET /s/t/:uuid → track ───────────────────────────────────
router.get("/t/:uuid", async (req, res) => {
	const client = appConfig.client;
	const { uuid } = req.params;
	const validId = UUID_RE.test(uuid);
	const shareUrl = `${client}/s/t/${uuid}`;
	const targetUrl = validId ? `${client}/?track=${uuid}` : `${client}/`;

	try {
		const track = validId
			? await TrackModel.findOne({ uuid })
					.select("title artist genre visibility cover")
					.populate("cover")
			: null;

		if (!track || track.visibility === "private")
			return send(res, genericPage(client, shareUrl, targetUrl), 60);

		const artist = clip(track.artist || "Unknown artist", 80);
		const genres = (track.genre ?? []).slice(0, 2).join(" · ");
		return send(
			res,
			renderPage({
				title: clip(track.title || "Untitled", 90),
				description: `${artist}${genres ? ` · ${genres}` : ""} — listen on ${SITE}`,
				image: previewImage(track.cover?.url) || `${client}/preview.png`,
				shareUrl,
				targetUrl,
			}),
		);
	} catch (err) {
		console.error("[Share] track preview:", err);
		return send(res, genericPage(client, shareUrl, targetUrl), 0);
	}
});

// ── GET /s/p/:uuid → playlist ────────────────────────────────
router.get("/p/:uuid", async (req, res) => {
	const client = appConfig.client;
	const { uuid } = req.params;
	const validId = UUID_RE.test(uuid);
	const shareUrl = `${client}/s/p/${uuid}`;
	const targetUrl = validId
		? `${client}/playlist?identifier=${uuid}`
		: `${client}/`;

	try {
		const playlist = validId
			? await PlaylistModel.findOne({ uuid })
					.select("name description visibility cover trackIds user")
					.populate("cover")
					.populate("user", "username")
			: null;

		if (!playlist || playlist.visibility !== "public")
			return send(res, genericPage(client, shareUrl, targetUrl), 60);

		let coverUrl = playlist.cover?.url;
		if (!coverUrl && playlist.trackIds?.length) {
			const first = await TrackModel.findById(playlist.trackIds[0])
				.select("cover")
				.populate("cover");
			coverUrl = first?.cover?.url;
		}

		const count = playlist.trackIds?.length ?? 0;
		const by = playlist.user?.username
			? `by @${playlist.user.username} · `
			: "";
		const desc = playlist.description
			? ` — ${clip(playlist.description, 100)}`
			: "";
		return send(
			res,
			renderPage({
				title: clip(playlist.name, 90),
				description: `Playlist ${by}${count} ${count === 1 ? "track" : "tracks"}${desc}`,
				image: previewImage(coverUrl) || `${client}/preview.png`,
				shareUrl,
				targetUrl,
			}),
		);
	} catch (err) {
		console.error("[Share] playlist preview:", err);
		return send(res, genericPage(client, shareUrl, targetUrl), 0);
	}
});

module.exports = router;
