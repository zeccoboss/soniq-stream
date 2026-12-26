/** biome-ignore-all assist/source/organizeImports: <> */
import { router } from "@zecco/routes/router.js";
import { store } from "@zecco/store/index.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import { showActionSheet } from "@zecco/components/ActionSheet/ActionSheet.js";
import { showModal } from "@zecco/components/Modal/Modal.js";
import { trackService } from "@zecco/services/api/track.service.js";
import { showOptionsMenu } from "@zecco/components/OptionsMenu/OptionsMenu";
import { buildTrackActions } from "@zecco/helpers/track-options.js";
import { requireAuth } from "@zecco/utils/require-auth.js";
import { showGenrePickerModal } from "@zecco/components/GenrePickerModal/GenrePickerModal.js";
import { isTrackLiked, setTrackLiked } from "@zecco/helpers/track-like.js";

const pendingLikes = new Set();
const escapeHtml = (value = "") =>
	String(value).replace(
		/[&<>"']/g,
		(char) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[char],
	);

const getHomeTracks = (data) => [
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

const downloadHomeTrack = async (track) => {
	if (!requireAuth("download songs")) return;
	try {
		const response = await trackService.getDownloadUrl(track.uuid);
		const url = response?.data?.downloadUrl;
		if (!url) throw new Error("No download url");
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download =
			`${track.artist} - ${track.title}`
				.replace(/[\\/:*?"<>|]/g, "")
				.trim() || "track";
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
	{ state, setState, setData, ctx, data = {}, refreshForYou },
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
			{
				label: "Profile",
				icon: "bi-person",
				onClick: () => router.navigate("/profile"),
			},
			{
				label: "Settings",
				icon: "bi-gear",
				onClick: () => router.navigate("/settings"),
			},
		];
		if (Array.isArray(user.roles) && user.roles.includes("Admin")) {
			actions.push(
				{
					label: "Admin",
					icon: "bi-shield-lock",
					onClick: () => router.navigate("/admin"),
				},
				{
					label: "Dashboard",
					icon: "bi-speedometer2",
					onClick: () => router.navigate("/dashboard"),
				},
			);
		}
		showActionSheet({ title: "Your account", actions });
	});
	root
		.querySelector("#home-mob-notifications")
		?.addEventListener("click", () => {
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
		.querySelectorAll(
			".home-track-list, .home-pager, .home-hscroll, .home-mob-scroll",
		)
		.forEach((container) => {
			container.addEventListener("click", (e) => {
				const moreButton = e.target.closest("[data-track-more]");
				if (moreButton) {
					e.stopPropagation();
					const track = getHomeTracks(data).find(
						(item) => item.uuid === moreButton.dataset.uuid,
					);
					if (!track) return;
					showOptionsMenu(moreButton, {
						...buildTrackActions(track, {
							section: "home",
							anchorEl: moreButton,
						}),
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
					const track = getHomeTracks(data).find(
						(item) => item.uuid === uuid,
					);
					if (!track) return;
					const setLiked = (liked) => {
						setTrackLiked(uuid, liked, track);
						root
							.querySelectorAll(
								`[data-uuid="${CSS.escape(uuid)}"] [data-track-like]`,
							)
							.forEach((button) => {
								button.classList.toggle("is-liked", liked);
								button.setAttribute("aria-pressed", String(liked));
								const icon = button.querySelector("i");
								icon?.classList.toggle("bi-heart", !liked);
								icon?.classList.toggle("bi-heart-fill", liked);
							});
					};
					const previous = isTrackLiked(track);
					setLiked(!previous);
					pendingLikes.add(uuid);
					root
						.querySelectorAll(
							`[data-uuid="${CSS.escape(uuid)}"] [data-track-like]`,
						)
						.forEach((button) => {
							button.disabled = true;
						});
					trackService
						.toggleLike(uuid)
						.then((res) => {
							if (typeof res?.liked === "boolean") setLiked(res.liked);
						})
						.catch(() => {
							setLiked(previous);
							toast({
								message: "Couldn't update your likes.",
								type: "error",
							});
						})
						.finally(() => {
							pendingLikes.delete(uuid);
							root
								.querySelectorAll(
									`[data-uuid="${CSS.escape(uuid)}"] [data-track-like]`,
								)
								.forEach((button) => {
									button.disabled = false;
								});
						});
					return;
				}
				// Track row
				const row = e.target.closest(".home-track-row");
				if (row) {
					handleTrackPlay(row.dataset.uuid, row.dataset.index, data, row, root);
					return;
				}
				// Track card
				const card = e.target.closest(".home-track-card");
				if (card) {
					handleTrackPlay(card.dataset.uuid, null, data, card, root);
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
				router.navigate(
					`/search?q=${encodeURIComponent(genre)}&filter=genres`,
				);
		});
	});

	// Genre row "see all" in discover
	root
		.querySelector("#home-see-all-genres")
		?.addEventListener("click", () =>
			router.navigate("/search?filter=genres"),
		);

	// ── 9. For You — taste setup chips ───────────────────────
	const tasteChips = root.querySelector("#home-taste-chips");
	if (tasteChips) {
		tasteChips.addEventListener("click", (e) => {
			const chip = e.target.closest(".home-taste-chip");
			if (!chip) return;

			const action = chip.dataset.action;
			if (action === "pick-genres" && requireAuth("pick genres")) {
				showGenrePickerModal({ onSaved: refreshForYou });
			}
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
const handleTrackPlay = (trackUuid, indexHint, data, trackElement, root) => {
	if (!trackUuid) return;

	// ── Gesture unlock FIRST (synchronously in the click handler) ──
	store.player.ensureAudioContext();

	// 1. Build a flat pool from all homepage sections to find the track metadata object
	const pool = getHomeTracks(data);

	// 2. Locate the track object explicitly checking the t.uuid field
	const track = pool.find((t) => t.uuid === trackUuid);
	if (!track) {
		console.warn("[homeEvents] Track not found in pool:", trackUuid);
		return;
	}

	// 3. Extract the parent section array where this track lives to use as the playlist queue
	const queue = buildContextualQueue(trackUuid, data);
	const startIndex = queue.findIndex((t) => t.uuid === trackUuid);
	const activeGenre = root.querySelector("#home-genre-chips .home-chip.active")?.dataset.genre;
	const sectionTitle = trackElement
		?.closest(".home-sec")
		?.querySelector(".home-sec-title")
		?.textContent?.trim();
	const source = activeGenre && activeGenre !== "all" ? activeGenre : sectionTitle;

	// 4. Pass the contextual queue and start index directly to your updated PlayerStore
	store.player
		.loadQueue(
			queue.length ? queue : [track],
			startIndex >= 0 ? startIndex : 0,
			source || "Home",
		)
		.catch((err) => {
			console.error("[homeEvents] Play error:", err);
			toast({ message: "Couldn't play this track.", type: "error" });
		});
	import("@zecco/pages/Player/PlayerPage.js")
		.then(({ openPlayerOverlay }) => openPlayerOverlay())
		.catch((err) =>
			console.error("[homeEvents] Could not open full player:", err),
		);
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
