import { router } from "@zecco/routes/router.js";
import { store } from "@zecco/store/index.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import { showActionSheet } from "@zecco/components/ActionSheet/ActionSheet.js";
import { showModal } from "@zecco/components/Modal/Modal.js";
import { trackService } from "@zecco/services/api/track.service.js";
import { playlistService } from "@zecco/services/api/playlist.service.js";
import showPlaylistModal from "@zecco/components/PlaylistModal/PlaylistModal.js";
import { requireAuth } from "@zecco/utils/require-auth.js";
import { showOptionsMenu } from "@zecco/components/OptionsMenu/OptionsMenu";
import { viewNavigate } from "@zecco/utils/view-navigate.js";
import { openSleepTimerMenu } from "@zecco/utils/sleep-timer.helper.js";

const pendingLikes = new Set();
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
	"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

const getHomeTracks = (data) => [
	...(data.newUploads ?? []), ...(data.trending ?? []), ...(data.topTracks ?? []),
	...(data.popularRightNow ?? []), ...(data.recentPlays ?? []), ...(data.liked ?? []),
	...(data.genreRecs ?? []), ...(data.trendingTracks ?? []), ...(data.newThisWeek ?? []),
];

const downloadHomeTrack = async (track) => {
	if (!requireAuth("download songs")) return;
	try {
		const response = await trackService.getDownloadUrl(track.uuid);
		const url = response?.data?.downloadUrl;
		if (!url) throw new Error("No download url");
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = `${track.artist} - ${track.title}`.replace(/[\\/:*?"<>|]/g, "").trim() || "track";
		anchor.rel = "noopener";
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		toast({ message: "Download started", type: "success" });
	} catch {
		toast({ message: "Couldn't download this track", type: "error" });
	}
};

/**
 * homeEvents — Home page interaction layer
 *
 * Wired after every render by HomePage.js.
 * Uses event delegation wherever possible to avoid
 * re-attaching listeners on genre/filter re-renders.
 *
 * @param {Element} root  — The rendered home section
 * @param {Object}  api   — { state, setState, setData, ctx, data }
 */
export const homeEvents = (
	root,
	{ state, setState, setData, ctx, data = {} },
) => {
	root.querySelector("#home-mob-avatar")?.addEventListener("click", () => {
		const user = store.auth.user;
		if (!user) {
			showModal({
				title: "Sign in to continue",
				message: "Sign in to open your account pages.",
				type: "info",
				icon: "bi-box-arrow-in-right",
				confirmLabel: "Go to Login",
				onConfirm: () => router.navigate("/auth/login"),
			});
			return;
		}
		const actions = [
			{ label: "Profile", icon: "bi-person", onClick: () => router.navigate("/profile") },
			{ label: "Settings", icon: "bi-gear", onClick: () => router.navigate("/settings") },
		];
		if (Array.isArray(user.roles) && user.roles.includes("Admin")) {
			actions.push(
				{ label: "Admin", icon: "bi-shield-lock", onClick: () => router.navigate("/admin") },
				{ label: "Dashboard", icon: "bi-speedometer2", onClick: () => router.navigate("/dashboard") },
			);
		}
		showActionSheet({ title: "Your account", actions });
	});
	root.querySelector("#home-mob-notifications")?.addEventListener("click", () => {
		if (!store.auth.user) {
			showModal({
				title: "Sign in to continue",
				message: "Sign in to view your notifications.",
				type: "info",
				icon: "bi-box-arrow-in-right",
				confirmLabel: "Go to Login",
				onConfirm: () => router.navigate("/auth/login"),
			});
			return;
		}
		router.navigate("/notification");
	});

	if (state !== "content") {
		// Only wire retry on non-content states
		root
			.querySelector("#home-retry-btn")
			?.addEventListener("click", () => setState("skeleton"));
		root
			.querySelector("#home-mob-retry-btn")
			?.addEventListener("click", () => setState("skeleton"));
		return;
	}

	// ── 1. Retry ─────────────────────────────────────────────
	root
		.querySelector("#home-retry-btn")
		?.addEventListener("click", () => setState("skeleton"));
	root
		.querySelector("#home-mob-retry-btn")
		?.addEventListener("click", () => setState("skeleton"));

	// ── 2. Search bars → /search ─────────────────────────────
	root
		.querySelectorAll(
			"#home-fake-search, #home-discover-search, #home-mob-search",
		)
		.forEach((bar) => {
			bar.addEventListener("click", () => router.navigate("/search"));
			bar.addEventListener("keydown", (e) => {
				if (e.key === "Enter" || e.key === " ") router.navigate("/search");
			});
		});

	// ── 3. Genre chips — filter newUploads + topTracks in-view ─
	const genreChipsContainer = root.querySelector("#home-genre-chips");
	if (genreChipsContainer) {
		genreChipsContainer.addEventListener("click", (e) => {
			const chip = e.target.closest(".home-chip");
			if (!chip) return;

			const genre = chip.dataset.genre ?? "all";

			// Filter track lists in memory — no server call
			const filtered =
				genre === "all"
					? {
							activeGenre: "all",
							filteredUploads: data.newUploads ?? [],
							filteredTop: data.topTracks ?? [],
							filteredTrending: data.trending ?? [],
						}
					: {
							activeGenre: genre,
							filteredUploads: (data.newUploads ?? []).filter(
								(t) =>
									normaliseGenre(t.genre) === normaliseGenre(genre),
							),
							filteredTop: (data.topTracks ?? []).filter(
								(t) =>
									normaliseGenre(t.genre) === normaliseGenre(genre),
							),
							filteredTrending: (data.trending ?? []).filter(
								(t) =>
									normaliseGenre(t.genre) === normaliseGenre(genre),
							),
						};

			setData({
				activeGenre: filtered.activeGenre,
				// Pass filtered slices — views read these if present,
				// fall back to unfiltered if genre has no matches
				newUploads: filtered.filteredUploads.length
					? filtered.filteredUploads
					: genre === "all"
						? data.newUploads
						: [],
				topTracks: filtered.filteredTop.length
					? filtered.filteredTop
					: genre === "all"
						? data.topTracks
						: [],
				trending: filtered.filteredTrending.length
					? filtered.filteredTrending
					: genre === "all"
						? data.trending
						: [],
			});
		});
	}

	// ── 4. Explore filter chips — show/hide sections ──────────
	const exploreFilters = root.querySelector("#home-explore-filters");
	if (exploreFilters) {
		exploreFilters.addEventListener("click", (e) => {
			const chip = e.target.closest(".home-filter-chip");
			if (!chip) return;

			const filter = chip.dataset.filter ?? "all";
			setData({ activeFilter: filter });

			// Scroll to the matching section if not "all"
			if (filter !== "all") {
				const target = root.querySelector(`[data-section="${filter}"]`);
				if (target) {
					target.scrollIntoView({ behavior: "smooth", block: "start" });
				}
			}
		});
	}

	// ── 5 & 6. Track interaction — rows + cards ───────────────
	// Delegated on the scroll containers so new content from
	// genre filtering is also covered without re-attaching
	root
		.querySelectorAll(".home-track-list, .home-pager, .home-hscroll, .home-mob-scroll")
		.forEach((container) => {
			container.addEventListener("click", (e) => {
				const moreButton = e.target.closest("[data-track-more]");
				if (moreButton) {
					e.stopPropagation();
					const track = getHomeTracks(data).find((item) => item.uuid === moreButton.dataset.uuid);
					if (!track) return;
					showOptionsMenu(moreButton, {
						title: track.title,
						actions: [
							{ label: "Add to playlist", icon: "bi-music-note-list", onClick: async () => {
								try {
									const response = await playlistService.getPicker(track.uuid);
									const playlists = response?.data ?? [];
									const createAndAdd = () => showPlaylistModal({ onCreate: async ({ name, description, visibility }) => {
										const created = await playlistService.create({ name, description, visibility });
										const playlistUuid = created?.data?.uuid;
										if (!playlistUuid) return;
										await playlistService.toggleTrack({ playlistUuid, trackUuid: track.uuid, action: "add" });
										toast({ message: `Added to "${name}"`, type: "success" });
									} });
									if (!playlists.length) return createAndAdd();
									showOptionsMenu(moreButton, {
										title: "Add to playlist",
										actions: [
											...playlists.map((playlist) => ({
												label: escapeHtml(playlist.name ?? ""),
												icon: playlist.hasTrack ? "bi-check-circle-fill" : "bi-plus-circle",
												onClick: async () => {
													try {
														await playlistService.toggleTrack({ playlistUuid: playlist.uuid, trackUuid: track.uuid, action: playlist.hasTrack ? "remove" : "add" });
														toast({ message: playlist.hasTrack ? `Removed from "${playlist.name}"` : `Added to "${playlist.name}"`, type: "success" });
													} catch { toast({ message: "Couldn't update that playlist", type: "error" }); }
												},
											})),
											{ label: "New playlist", icon: "bi-plus-lg", onClick: createAndAdd },
										],
									});
								} catch { toast({ message: "Couldn't load your playlists", type: "error" }); }
							} },
							{ label: "Share", icon: "bi-share", onClick: async () => {
								const url = `${location.origin}/?track=${track.uuid}`;
								try {
									if (navigator.share) await navigator.share({ title: track.title, text: `${track.title} — ${track.artist}`, url });
									else { await navigator.clipboard.writeText(url); toast({ message: "Link copied", type: "success" }); }
									trackService.shareTrack(track.uuid, {}).catch(() => {});
								} catch (error) {
									if (error?.name !== "AbortError") toast({ message: "Couldn't share this track", type: "error" });
								}
							} },
							{ label: "Go to Artist", icon: "bi-person-circle", onClick: () => track.user?.uuid && viewNavigate("/profile", { identifier: track.user.uuid }) },
							{ label: "Download", icon: "bi-download", onClick: () => downloadHomeTrack(track) },
							{ label: "Sleep timer", icon: "bi-moon-stars", onClick: () => openSleepTimerMenu(moreButton) },
						],
					});
					return;
				}
				const likeButton = e.target.closest("[data-track-like]");
				if (likeButton) {
					e.stopPropagation();
					const trackElement = likeButton.closest("[data-uuid]");
					const uuid = trackElement?.dataset.uuid;
					if (!uuid) return;
					if (!requireAuth("like tracks")) return;
					if (pendingLikes.has(uuid)) return;
					const pool = [
						...(data.newUploads ?? []), ...(data.trending ?? []), ...(data.topTracks ?? []),
						...(data.popularRightNow ?? []), ...(data.recentPlays ?? []), ...(data.liked ?? []),
						...(data.genreRecs ?? []), ...(data.trendingTracks ?? []), ...(data.newThisWeek ?? []),
					];
					const track = pool.find((item) => item.uuid === uuid);
					if (!track) return;
					const setLiked = (liked) => {
						track.isLiked = liked;
						root.querySelectorAll(`[data-uuid="${CSS.escape(uuid)}"] [data-track-like]`).forEach((button) => {
							button.classList.toggle("is-liked", liked);
							button.setAttribute("aria-pressed", String(liked));
							const icon = button.querySelector("i");
							icon?.classList.toggle("bi-heart", !liked);
							icon?.classList.toggle("bi-heart-fill", liked);
						});
					};
					const previous = !!track.isLiked;
					setLiked(!previous);
					pendingLikes.add(uuid);
					root.querySelectorAll(`[data-uuid="${CSS.escape(uuid)}"] [data-track-like]`).forEach((button) => { button.disabled = true; });
					trackService.toggleLike(uuid).then((res) => {
						if (typeof res?.liked === "boolean") setLiked(res.liked);
					}).catch(() => {
						setLiked(previous);
						toast({ message: "Couldn't update your likes.", type: "error" });
					}).finally(() => {
						pendingLikes.delete(uuid);
						root.querySelectorAll(`[data-uuid="${CSS.escape(uuid)}"] [data-track-like]`).forEach((button) => { button.disabled = false; });
					});
					return;
				}
				// Track row
				const row = e.target.closest(".home-track-row");
				if (row) {
					handleTrackPlay(row.dataset.uuid, row.dataset.index, data);
					return;
				}
				// Track card
				const card = e.target.closest(".home-track-card");
				if (card) {
					handleTrackPlay(card.dataset.uuid, null, data);
					return;
				}
				// Artist card
				const artist = e.target.closest(".home-artist-card");
				if (artist?.dataset.username) {
					router.navigate(`/profile/${artist.dataset.username}`);
					return;
				}
			});
		});

	// ── 7. "See all" buttons → search with query ─────────────
	const seeAllMap = {
		"home-see-all-uploads": "/search?filter=new",
		"home-see-all-trending": "/search?filter=trending",
		"home-see-all-top": "/search?filter=top",
		"home-see-all-genres": "/search?filter=genres",
		"home-see-all-recent": "/library?tab=recent",
		"home-see-all-liked": "/library?tab=liked",
		"home-see-all-popular": "/search?filter=popular",
		"home-see-all-genre-recs": `/search?q=${encodeURIComponent(data.topGenre ?? "")}&filter=genres`,
		// Explore tab
		"home-explore-see-all-genres": "/search?filter=genres",
		"home-explore-see-all-artists": "/search?filter=artists",
		"home-explore-see-all-trending": "/search?filter=trending",
		"home-explore-see-all-new": "/search?filter=new",
	};

	Object.entries(seeAllMap).forEach(([id, path]) => {
		root.querySelector(`#${id}`)?.addEventListener("click", () => {
			router.navigate(path);
		});
	});

	// Genre card clicks → search filtered by that genre
	root.querySelectorAll(".home-genre-card").forEach((card) => {
		card.addEventListener("click", () => {
			const genre = card.dataset.genre;
			if (genre)
				router.navigate(`/search?q=${encodeURIComponent(genre)}&filter=genres`);
		});
	});

	// Genre row "see all" in discover
	root
		.querySelector("#home-see-all-genres")
		?.addEventListener("click", () =>
			router.navigate("/search?filter=genres"),
		);

	// ── 9. For You — taste setup chips ───────────────────────
	// Stubs — wire to modal when modal system is integrated
	const tasteChips = root.querySelector("#home-taste-chips");
	if (tasteChips) {
		tasteChips.addEventListener("click", (e) => {
			const chip = e.target.closest(".home-taste-chip");
			if (!chip) return;

			const action = chip.dataset.action;
			// TODO: replace console.logs with showModal() calls
			if (action === "pick-genres")
				console.log("[Home] Open genre picker modal");
		});
	}

	// ── 11. Empty banner CTA → discover ──────────────────────
	root.querySelectorAll('[href="/?tab=discover"]').forEach((el) => {
		el.addEventListener("click", (e) => {
			e.preventDefault();
			router.replace("/?tab=discover");
		});
	});
};

// ── Helpers ──────────────────────────────────────────────────

/**
 * Normalise genre strings for comparison
 * "Hip-Hop" === "hip-hop" === "hip hop"
 */
const normaliseGenre = (genre = "") =>
	genre.toLowerCase().replace(/[\s-]/g, "");

/**
 * Find a track by id across all data sections and play it
 * UPDATED: Added indexHint back to parameter signature to match event execution calls cleanly
 */
const handleTrackPlay = (trackUuid, indexHint, data) => {
	if (!trackUuid) return;

	// ── Gesture unlock FIRST (synchronously in the click handler) ──
	store.player.ensureAudioContext();

	// 1. Build a flat pool from all homepage sections to find the track metadata object
	const pool = [
		...(data.newUploads ?? []),
		...(data.trending ?? []),
		...(data.topTracks ?? []),
		...(data.popularRightNow ?? []),
		...(data.recentPlays ?? []),
		...(data.liked ?? []),
		...(data.genreRecs ?? []),
		...(data.trendingTracks ?? []),
		...(data.newThisWeek ?? []),
	];

	// 2. Locate the track object explicitly checking the t.uuid field
	const track = pool.find((t) => t.uuid === trackUuid);
	if (!track) {
		console.warn("[homeEvents] Track not found in pool:", trackUuid);
		return;
	}

	// 3. Extract the parent section array where this track lives to use as the playlist queue
	const queue = buildContextualQueue(trackUuid, data);
	const startIndex = queue.findIndex((t) => t.uuid === trackUuid);

	// 4. Pass the contextual queue and start index directly to your updated PlayerStore
	store.player
		.loadQueue(
			queue.length ? queue : [track],
			startIndex >= 0 ? startIndex : 0,
		)
		.catch((err) => {
			console.error("[homeEvents] Play error:", err);
			toast({ message: "Couldn't play this track.", type: "error" });
		});
};
/**
 * Build a queue from the section that contains the given trackUuid.
 * Keeps context — clicking a trending track queues all trending tracks.
 */
const buildContextualQueue = (trackUuid, data) => {
	const sections = [
		data.newUploads,
		data.trending,
		data.topTracks,
		data.popularRightNow,
		data.recentPlays,
		data.liked,
		data.genreRecs,
		data.trendingTracks,
		data.newThisWeek,
	].filter(Boolean);

	for (const section of sections) {
		const found = section.find((t) => t.uuid === trackUuid);
		if (found) return section;
	}

	return [];
};
