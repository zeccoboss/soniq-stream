import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { HomeDesktop } from "./HomeDesktop.js";
import { HomeMobile } from "./HomeMobile.js";
import { homeEvents } from "@zecco/pages/Home/home.events.js";
import { store } from "@zecco/store/index.js";
import { trackService } from "@zecco/services/api/track.service.js";
import { notificationPoller } from "@zecco/services/notification.poller.js";
import { autoMarquee } from "@zecco/pages/Player/marquee.js";
import { rememberLikedTracks } from "@zecco/helpers/track-like.js";

const feedCache = {
	data: null,
	cachedAt: null,
};

const CACHE_DURATION = 30 * 1000; // 30 seconds

export const HomePage = async (ctx) => {
	const root = document.createElement("section");
	root.className = "home-page";

	let state = "skeleton";
	let isMounted = true;
	let controller = null;
	const stopMarquees = autoMarquee(
		".home-track-title, .home-track-artist, .home-card-title, .home-card-artist",
		root,
	);

	let data = {
		user: store?.auth.user ?? null,
		isLoggedIn: store?.auth?.isLoggedIn || !!store?.auth?.user,
		unreadCount: 0,

		// Discover
		genres: [],
		newUploads: [],
		allNewUploads: [],
		trending: [],
		allTrending: [],
		topTracks: [],
		allTopTracks: [],
		popularRightNow: [],
		activeGenre: "all",

		// Explore
		trendingArtists: [],
		newThisWeek: [],
		trendingTracks: [],
		activeFilter: "all",

		// For You
		hasEnoughData: false,
		recentPlays: [],
		liked: [],
		genreRecs: [],
		topGenre: null,
	};

	const isMobile = mobileScreen.matches;
	const UI = isMobile ? HomeMobile : HomeDesktop;
	const paintMobileUnreadBadge = () => {
		const badge = root.querySelector(".home-mob-unread-badge");
		if (!badge) return;
		const count = Math.max(0, Number(data.unreadCount) || 0);
		badge.textContent = count > 9 ? "9+" : count ? String(count) : "";
		badge.hidden = count === 0;
	};
	const onUnread = (event) => {
		data.unreadCount = Number(event.detail?.count) || 0;
		paintMobileUnreadBadge();
	};
	window.addEventListener("notifications:unread", onUnread);
	data.unreadCount = notificationPoller.getCount();

	const render = async () => {
		if (!isMounted) return;
		const previousView = root.firstElementChild;
		const restoreScroll = !(
			state === "content" &&
			previousView?.querySelector('[data-content="skeleton"]')
		);
		const scrollTops = [
			...root.querySelectorAll(".home-scroll, .home-mob-scroll"),
		].map((container) => container.scrollTop);
		const chipScrollLeft = ["home-genre-chips", "home-explore-filters"].map(
			(id) => root.querySelector(`#${id}`)?.scrollLeft ?? null,
		);
		const view = await UI({ state, ctx, data });
		root.replaceChildren(view);
		if (restoreScroll) {
			root
				.querySelectorAll(".home-scroll, .home-mob-scroll")
				.forEach((container, index) => {
					if (scrollTops[index] !== undefined)
						container.scrollTop = scrollTops[index];
				});
			["home-genre-chips", "home-explore-filters"].forEach((id, index) => {
				const container = root.querySelector(`#${id}`);
				if (container && chipScrollLeft[index] !== null)
					container.scrollLeft = chipScrollLeft[index];
			});
		}
		paintMobileUnreadBadge();
		homeEvents(root, { state, setState, setData, ctx, data, refreshForYou });
	};

	const setState = async (newState) => {
		state = newState;
		if (newState === "skeleton") {
			loadData();
		} else {
			await render();
		}
	};

	const setData = async (updates, { cache = true } = {}) => {
		data = { ...data, ...updates };
		if (cache && feedCache.data) {
			feedCache.data = { ...feedCache.data, ...updates };
		}
		await render();
	};

	const refreshForYou = async () => {
		const forYouRes = await trackService.getForYouFeed();
		rememberLikedTracks(forYouRes?.liked ?? []);
		await setData({
			isLoggedIn:
				forYouRes?.isLoggedIn ??
				(store?.auth?.isLoggedIn || !!store?.auth?.user),
			recentPlays: forYouRes?.recentPlays ?? [],
			liked: forYouRes?.liked ?? [],
			genreRecs: forYouRes?.genreRecs ?? [],
			needsGenres: forYouRes?.needsGenres ?? false,
			popularRightNow: forYouRes?.popularRightNow ?? data.popularRightNow,
			topGenre: forYouRes?.topGenre ?? null,
			hasEnoughData:
				forYouRes?.hasEnoughData ??
				((forYouRes?.recentPlays?.length ?? 0) > 0 ||
					(forYouRes?.liked?.length ?? 0) > 0),
		});
	};

	const loadData = async () => {
		try {
			if (!isMounted) return;

			const now = Date.now();
			if (
				feedCache.data &&
				feedCache.cachedAt &&
				now - feedCache.cachedAt < CACHE_DURATION
			) {
				data = {
					...feedCache.data,
					user: store?.auth.user ?? null,
					isLoggedIn: store?.auth?.isLoggedIn || !!store?.auth?.user,
					activeGenre: "all",
				};
				data.allNewUploads = data.allNewUploads ?? data.newUploads ?? [];
				data.allTopTracks = data.allTopTracks ?? data.topTracks ?? [];
				data.allTrending = data.allTrending ?? data.trending ?? [];
				data.newUploads = data.allNewUploads;
				data.topTracks = data.allTopTracks;
				data.trending = data.allTrending;
				if (!data.isLoggedIn) data.unreadCount = 0;
				state = "content";
				await render();
				return;
			}

			state = "skeleton";
			await render();

			data.user = store?.auth.user ?? null;
			data.isLoggedIn = store?.auth?.isLoggedIn || !!store?.auth?.user;

			controller?.abort();
			controller = new AbortController();
			const { signal } = controller;

			data.genres = [
				{
					name: "Afrobeats",
					icon: "bi-music-note-beamed",
					colorClass: "gc-afrobeats",
				},
				{
					name: "Highlife",
					icon: "bi-music-note",
					colorClass: "gc-highlife",
				},
				{ name: "Amapiano", icon: "bi-disc", colorClass: "gc-amapiano" },
				{ name: "Gospel", icon: "bi-heart", colorClass: "gc-gospel" },
				{ name: "Hip-Hop", icon: "bi-mic", colorClass: "gc-hiphop" },
				{ name: "Afropop", icon: "bi-vinyl", colorClass: "gc-afropop" },
				{ name: "R&B", icon: "bi-headphones", colorClass: "gc-rnb" },
				{
					name: "Reggae",
					icon: "bi-music-note-list",
					colorClass: "gc-reggae",
				},
				{ name: "Jazz", icon: "bi-speaker", colorClass: "gc-jazz" },
				{
					name: "Electronic",
					icon: "bi-soundwave",
					colorClass: "gc-electronic",
				},
				{
					name: "Classical",
					icon: "bi-music-note-beamed",
					colorClass: "gc-classical",
				},
				{ name: "Rock", icon: "bi-lightning", colorClass: "gc-rock" },
			];

			const FEED_LIMIT = 10;
			const [exploreResult, discoverResult, forYouResult, unreadResult] =
				await Promise.allSettled([
					trackService.getExploreFeed({ limit: FEED_LIMIT }, signal),
					trackService.getDiscoverFeed({ limit: FEED_LIMIT }, signal),
					trackService.getForYouFeed(signal),
					Promise.resolve({ count: notificationPoller.getCount() }),
				]);
			if (unreadResult.status === "fulfilled") {
				data.unreadCount = Number(unreadResult.value?.count) || 0;
			}

			// ── Explore Feed Parsing ────────────────────────
			if (exploreResult.status === "fulfilled") {
				const exploreRes = exploreResult.value;
				data.trendingArtists = exploreRes.trendingArtists ?? [];
				data.newThisWeek = exploreRes.newThisWeek ?? [];
				data.trendingTracks = exploreRes.trendingTracks ?? [];
				data.activeFilter = "all";
			} else {
				console.error(
					"[HomePage] Explore feed failed:",
					exploreResult.reason,
				);
			}

			// ── Discover Feed Parsing (Vastly Cleaned) ──────
			if (discoverResult.status === "fulfilled") {
				const discoverRes =
					discoverResult.value?.value || discoverResult.value;

				// Standard properties mapped with direct lookups
				data.newUploads = discoverRes?.newUploads ?? [];
				data.trending = discoverRes?.trending ?? [];
				data.topTracks = discoverRes?.topTracks ?? [];
				data.allNewUploads = data.newUploads;
				data.allTrending = data.trending;
				data.allTopTracks = data.topTracks;
				data.popularRightNow = discoverRes?.popular ?? [];
				data.activeGenre = "all";
			} else {
				console.error(
					"[HomePage] Discover feed failed:",
					discoverResult.reason,
				);
			}

			// ── For You Feed Parsing ────────────────────────
			if (forYouResult.status === "fulfilled") {
				const forYouRes = forYouResult.value;
				data.isLoggedIn =
					forYouRes?.isLoggedIn ??
					(store?.auth?.isLoggedIn || !!store?.auth?.user);
				data.recentPlays = forYouRes.recentPlays ?? [];
				data.liked = forYouRes.liked ?? [];
				rememberLikedTracks(data.liked);
				data.genreRecs = forYouRes.genreRecs ?? [];
				data.needsGenres = forYouRes.needsGenres ?? false;
				data.popularRightNow =
					forYouRes.popularRightNow ?? data.popularRightNow;
				data.topGenre = forYouRes.topGenre ?? null;
				data.hasEnoughData =
					forYouRes?.hasEnoughData ??
					(data.recentPlays.length > 0 || data.liked.length > 0);
			} else {
				console.error(
					"[HomePage] For You feed failed:",
					forYouResult.reason,
				);
			}

			if (!isMounted) return;

			feedCache.data = { ...data };
			feedCache.cachedAt = Date.now();

			state = "content";
			await render();
		} catch (err) {
			if (err?.name !== "AbortError" && isMounted) {
				console.error("[HomePage] Load error:", err);
				state = "error";
				await render();
			}
		}
	};

	loadData();

	root.__onUnmount = () => {
		isMounted = false;
		stopMarquees();
		window.removeEventListener("notifications:unread", onUnread);
		controller?.abort();
	};

	return root;
};

export const invalidateHomeCache = () => {
	feedCache.data = null;
	feedCache.cachedAt = null;
};
