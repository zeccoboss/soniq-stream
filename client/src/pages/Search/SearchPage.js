import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { SearchDesktop } from "./SearchDesktop.js";
import { SearchMobile } from "./SearchMobile.js";
import { searchService } from "@zecco/services/api/search.service.js";
import { store } from "@zecco/store/index.js";
import { formatTrackDuration } from "@zecco/utils/format-track-duration.js";
import { toCoverUrl, escapeHtml } from "@zecco/pages/Library/library.helpers.js";

export const SearchPage = async (ctx) => {
	const root = document.createElement("section");
	root.className = "search-page";
	let state = "idle";
	let data = {
		query: ctx?.query?.q ?? "",
		filter: ctx?.query?.filter ?? "all",
		isLoggedIn: store.auth.isLoggedIn,
		results: null,
	};
	let controller = null;
	let mounted = true;
	let debounceTimer = null;

	const render = async () => {
		if (!mounted) return;
		const UI = mobileScreen.matches ? SearchMobile : SearchDesktop;
		const view = await UI({ state, ctx, data });
		if (!mounted) return;
		root.replaceChildren(view);
		if (data.results) hydrateResults();
	};

	const hydrateResults = () => {
		const results = data.results ?? {};
		const tracks = results.tracks ?? [];
		const artists = results.artists ?? [];
		const top = results.topResult;
		const isMobile = mobileScreen.matches;
		const trackList = root.querySelector(isMobile ? "#srch-mob-tracks-list" : "#srch-tracks-list");
		const artistList = root.querySelector(isMobile ? "#srch-mob-artists-list" : "#srch-artists-list");
		const topTitle = root.querySelector(isMobile ? "#srch-mob-top-title" : "#srch-top-title");
		const topSub = root.querySelector(isMobile ? "#srch-mob-top-sub" : "#srch-top-sub");
		const topType = root.querySelector(isMobile ? "#srch-mob-top-type" : "#srch-top-type");
		const topImg = root.querySelector(isMobile ? "#srch-mob-top-cover-img" : "#srch-top-cover-img");
		if (trackList) trackList.innerHTML = tracks.map((track, index) => `
			<div class="srch-track-row" data-search-track="${escapeHtml(track.uuid ?? "")}" data-search-index="${index}">
				<img class="srch-track-cover" src="${escapeHtml(toCoverUrl(track.cover))}" alt="" onerror="this.style.display='none'" />
				<div class="srch-track-info"><p class="srch-track-title">${escapeHtml(track.title || track.name || "Untitled track")}</p><p class="srch-track-artist">${escapeHtml(track.artist || "Unknown artist")}</p></div>
				<span class="srch-track-duration">${formatTrackDuration(track.duration)}</span>
			</div>`).join("");
		if (artistList) artistList.innerHTML = artists.map((artist) => `
			<a class="srch-artist-card" href="/profile?identifier=${encodeURIComponent(artist.uuid ?? "")}">
				<img src="${escapeHtml(toCoverUrl(artist.avatar))}" alt="" onerror="this.style.visibility='hidden'" />
				<span>${escapeHtml(artist.displayName || artist.fullname || artist.username || "Artist")}</span>
			</a>`).join("");
		if (top) {
			if (topTitle) topTitle.textContent = top.title || top.name || top.displayName || top.fullname || top.username || "Search result";
			if (topSub) topSub.textContent = top.artist || top.username || "";
			if (topType) topType.textContent = top.type || "Track";
			if (topImg) topImg.src = toCoverUrl(top.cover ?? top.avatar);
		}
	};

	const runSearch = async (query = data.query, filter = data.filter) => {
		data = { ...data, query, filter };
		if (!query.trim()) {
			controller?.abort();
			data.results = null;
			state = "idle";
			await render();
			return;
		}
		controller?.abort();
		controller = new AbortController();
		state = "skeleton";
		await render();
		try {
			const response = await searchService.search({ q: query.trim(), filter, signal: controller.signal });
			if (!mounted) return;
			data.results = response?.data ?? { tracks: [], artists: [], topResult: null };
			state = response?.state === "no-results" || (!data.results.tracks?.length && !data.results.artists?.length) ? "no-results" : "results";
		} catch (error) {
			if (!mounted || error?.name === "AbortError" || error?.code === "ERR_CANCELED") return;
			console.error("[SearchPage] Search failed:", error);
			state = "error";
		}
		await render();
	};

	root.addEventListener("input", (event) => {
		if (!event.target.matches("#search-input, #search-input-mob")) return;
		data.query = event.target.value;
		clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => runSearch(data.query), 300);
	});
	root.addEventListener("click", (event) => {
		const filter = event.target.closest("[data-filter]");
		if (filter) {
			runSearch(data.query, filter.dataset.filter);
			return;
		}
		if (event.target.closest("#srch-clear-btn, #srch-clear-btn-mob")) {
			data.query = "";
			data.results = null;
			render();
			return;
		}
		const genre = event.target.closest("[data-genre]");
		if (genre) {
			data.query = genre.dataset.genre;
			runSearch(data.query, "genres");
			return;
		}
		if (event.target.closest("#srch-retry-btn")) runSearch();
		const row = event.target.closest("[data-search-track]");
		if (row && data.results?.tracks) {
			store.player.loadQueue(data.results.tracks, Number(row.dataset.searchIndex));
		}
		if (event.target.closest("#srch-top-play, #srch-mob-top-play")) {
			const top = data.results?.topResult;
			if (top?.uuid && data.results?.tracks?.length) {
				const index = data.results.tracks.findIndex((track) => track.uuid === top.uuid);
				store.player.loadQueue(data.results.tracks, Math.max(index, 0));
			}
		}
	});

	await render();
	if (data.query) runSearch(data.query, data.filter);
	root.__onUnmount = () => {
		mounted = false;
		clearTimeout(debounceTimer);
		controller?.abort();
	};
	return root;
};

export default SearchPage;
