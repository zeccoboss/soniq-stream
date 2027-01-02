/** biome-ignore-all assist/source/organizeImports: <imports not organized> */
import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { SearchDesktop } from "./SearchDesktop.js";
import { SearchMobile } from "./SearchMobile.js";
import { searchService } from "@zecco/services/api/search.service.js";
import { store } from "@zecco/store/index.js";
import defaultCover from "@zecco/assets/images/track-cover.png";
import defaultAvatar from "@zecco/assets/images/default-profile.png";
import {
	toCoverUrl,
	escapeHtml,
	toPlayerTrack,
} from "@zecco/pages/Library/library.helpers.js";
import {
	requestSuggestions,
	loadRecentSearches,
	saveRecentSearch,
	clearRecentSearches,
} from "./search.events.js";
import { isTrackLiked, toggleTrackLiked } from "@zecco/helpers/track-like.js";
import { showOptionsMenu } from "@zecco/components/OptionsMenu/OptionsMenu.js";
import { buildTrackActions } from "@zecco/helpers/track-options.js";
import { viewNavigate } from "@zecco/utils/view-navigate";

const avatarUrl = (avatar) => {
	const url = toCoverUrl(avatar);
	return url === defaultCover ? defaultAvatar : url;
};

export const SearchPage = async (ctx) => {
	const root = document.createElement("section");
	root.className = "search-page";
	const urlQuery = new URLSearchParams(location.search);
	let state = "idle";
	let data = {
		query: urlQuery.get("q") ?? ctx?.query?.q ?? "",
		filter: urlQuery.get("filter") ?? ctx?.query?.filter ?? "all",
		isLoggedIn: store.auth.isLoggedIn,
		results: null,
	};
	let controller = null;
	let mounted = true;
	let debounceTimer = null;
	let suggestionsNode = null;
	let renderVersion = 0;
	const rememberSearch = () => {
		const query = data.query.trim();
		if (!data.isLoggedIn || !query) return;
		saveRecentSearch(query).catch(() => {});
	};
	const updateUrl = () => {
		const url = new URL(location.href);
		if (data.query) url.searchParams.set("q", data.query);
		else url.searchParams.delete("q");
		url.searchParams.set("filter", data.filter || "all");
		history.replaceState(history.state, "", url);
	};

	const render = async () => {
		if (!mounted) return;
		const version = ++renderVersion;
		const UI = mobileScreen.matches ? SearchMobile : SearchDesktop;
		const view = await UI({ state, ctx, data });
		if (!mounted || version !== renderVersion) return;

		const current = root.firstElementChild;
		if (!current || current.id !== view.id) {
			root.replaceChildren(view); // first render, or desktop/mobile switch
		} else if (view.children[1]) {
			current.children[1].replaceWith(view.children[1]); // swap only the results area
		}

		const input = root.querySelector("#search-input, #search-input-mob");
		if (input && input.value !== data.query) input.value = data.query;
		input?.classList.toggle("active", Boolean(data.query));
		root
			.querySelectorAll("[data-filter]")
			.forEach((chip) =>
				chip.classList.toggle(
					"active",
					chip.dataset.filter === data.filter,
				),
			);
		const clear = root.querySelector("#srch-clear-btn, #srch-clear-btn-mob");
		if (clear) clear.hidden = !data.query;
		if (data.results) hydrateResults();
		if (data.isLoggedIn) {
			const recent = root.querySelector(
				"#srch-recent-list, #srch-mob-recent-list",
			);
			if (recent) loadRecentSearches(recent);
		}
		if (state === "results" || state === "no-results") {
			const scroll = root.querySelector(".srch-scroll");
			if (scroll) scroll.scrollTop = 0;
		}
	};

	const resetSearch = async () => {
		clearTimeout(debounceTimer);
		controller?.abort();
		controller = null;
		state = "idle";
		data.results = null;
		data.query = "";
		updateUrl();
		suggestionsNode?.replaceChildren();
		await render();
		root.querySelector("#search-input, #search-input-mob")?.focus();
	};

	const hydrateResults = () => {
		const results = data.results ?? {};
		const tracks = results.tracks ?? [];
		const artists = results.artists ?? [];
		const top = results.topResult;
		const isMobile = mobileScreen.matches;
		const trackList = root.querySelector(
			isMobile ? "#srch-mob-tracks-list" : "#srch-tracks-list",
		);
		const artistList = root.querySelector(
			isMobile ? "#srch-mob-artists-list" : "#srch-artists-list",
		);
		const topTitle = root.querySelector(
			isMobile ? "#srch-mob-top-title" : "#srch-top-title",
		);
		const topSub = root.querySelector(
			isMobile ? "#srch-mob-top-sub" : "#srch-top-sub",
		);
		const topType = root.querySelector(
			isMobile ? "#srch-mob-top-type" : "#srch-top-type",
		);
		const topImg = root.querySelector(
			isMobile ? "#srch-mob-top-cover-img" : "#srch-top-cover-img",
		);
		const topCard = root.querySelector(
			isMobile ? "#srch-mob-top-card" : "#srch-top-card",
		);
		const topPlay = root.querySelector(
			isMobile ? "#srch-mob-top-play" : "#srch-top-play",
		);
		const tracksSection = root.querySelector(
			isMobile ? "#srch-mob-tracks-section" : "#srch-tracks-section",
		);
		const artistsSection = root.querySelector(
			isMobile ? "#srch-mob-artists-section" : "#srch-artists-section",
		);
		if (tracksSection) tracksSection.hidden = tracks.length === 0;
		if (artistsSection) artistsSection.hidden = artists.length === 0;
		if (trackList)
			trackList.innerHTML = tracks
				.map(
					(track, index) => `
			<div class="srch-track-row" tabindex="0" data-search-track="${escapeHtml(track.uuid ?? "")}" data-search-index="${index}">
					<img class="srch-track-cover" src="${escapeHtml(toCoverUrl(track.cover))}" alt="" onerror="this.onerror=null;this.src='${defaultCover}'" />
				<div class="srch-track-info"><p class="srch-track-title">${escapeHtml(track.title || track.name || "Untitled track")}</p><p class="srch-track-artist">${escapeHtml(track.artist || "Unknown artist")}</p></div>
				<button class="srch-track-like" data-track-like type="button" aria-label="${isTrackLiked(track) ? "Unlike track" : "Like track"}" aria-pressed="${isTrackLiked(track)}"><i class="bi bi-heart${isTrackLiked(track) ? "-fill" : ""}"></i></button>
				<button class="srch-track-more" data-track-options type="button" aria-label="Track options"><i class="bi bi-three-dots"></i></button>
			</div>`,
				)
				.join("");
		if (artistList)
			artistList.innerHTML = artists
				.map(
					(artist) => `
					<a class="srch-artist-chip" href="/profile?identifier=${encodeURIComponent(artist.uuid ?? "")}">
						<div class="srch-artist-avatar">
							<img src="${escapeHtml(avatarUrl(artist.avatar))}" alt="" onerror="this.onerror=null;this.src='${defaultAvatar}'" />
						</div>
						<span class="srch-artist-name">${escapeHtml(artist.displayName || artist.username || "Artist")}</span>
					</a>`,
				)
				.join("");
		if (top) {
			const isArtist = top.type === "Artist";
			if (topPlay) topPlay.hidden = isArtist;
			if (topCard) {
				let chevron = topCard.querySelector(".srch-top-chevron");
				if (!chevron) {
					chevron = document.createElement("i");
					chevron.className = "bi bi-chevron-right srch-top-chevron";
					chevron.setAttribute("aria-hidden", "true");
					topCard.append(chevron);
				}
				chevron.hidden = !isArtist;
			}
			if (topTitle)
				topTitle.textContent =
					top.title ||
					top.name ||
					top.displayName ||
					top.fullname ||
					top.username ||
					"Search result";
			if (topSub)
				topSub.textContent = isArtist
					? top.username
						? `@${top.username}`
						: ""
					: top.artist || top.username || "";
			if (topType) topType.textContent = top.type || "Track";
			if (topImg) {
				topImg.src =
					top.type === "Artist"
						? avatarUrl(top.avatar)
						: toCoverUrl(top.cover);
				topImg.onerror = () => {
					topImg.onerror = null;
					topImg.src = top.type === "Artist" ? defaultAvatar : defaultCover;
				};
			}
		}
	};

	const runSearch = async (query = data.query, filter = data.filter) => {
		data = { ...data, query, filter };
		if (!query.trim()) {
			await resetSearch();
			return;
		}
		updateUrl();
		controller?.abort();
		controller = new AbortController();
		const searchController = controller;
		state = "skeleton";
		await render();
		try {
			const response = await searchService.search({
				q: query.trim(),
				filter,
				signal: searchController.signal,
			});
			if (!mounted || controller !== searchController) return;
			data.results = response?.data ?? {
				tracks: [],
				artists: [],
				topResult: null,
			};
			state =
				response?.state === "no-results" ||
				(!data.results.tracks?.length && !data.results.artists?.length)
					? "no-results"
					: "results";
		} catch (error) {
			if (
				!mounted ||
				controller !== searchController ||
				error?.name === "AbortError" ||
				error?.code === "ERR_CANCELED"
			)
				return;
			state = "error";
		}
		await render();
	};

	root.addEventListener("input", (event) => {
		if (!event.target.matches("#search-input, #search-input-mob")) return;
		data.query = event.target.value;
		updateUrl();
		if (!suggestionsNode) {
			suggestionsNode = document.createElement("div");
			suggestionsNode.className = "srch-suggestions";
			event.target.closest(".srch-input-wrap")?.append(suggestionsNode);
		}
		suggestionsNode.hidden = false;
		requestSuggestions(data.query, (items) => {
			if (!suggestionsNode) return;
			suggestionsNode.hidden = !items.length;
			suggestionsNode.innerHTML = items
				.map(
					(item) =>
						`<button type="button" data-suggestion="${escapeHtml(item.text ?? "")}">${escapeHtml(item.text ?? "")}</button>`,
				)
				.join("");
		});
		clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => runSearch(data.query), 300);
	});
	root.addEventListener("click", async (event) => {
		const filter = event.target.closest("[data-filter]");
		if (filter) {
			runSearch(data.query, filter.dataset.filter);
			return;
		}
		const suggestion = event.target.closest(
			"[data-suggestion], [data-recent-query]",
		);
		if (suggestion) {
			data.query =
				suggestion.dataset.suggestion ?? suggestion.dataset.recentQuery;
			suggestionsNode?.replaceChildren();
			if (suggestionsNode) suggestionsNode.hidden = true;
			rememberSearch();
			runSearch();
			return;
		}
		if (event.target.closest("#srch-clear-recent, #srch-mob-clear-recent")) {
			const list = root.querySelector(
				"#srch-recent-list, #srch-mob-recent-list",
			);
			if (list) clearRecentSearches(list).catch(() => {});
			return;
		}
		if (event.target.closest("#srch-clear-btn, #srch-clear-btn-mob")) {
			resetSearch();
			return;
		}
		const genre = event.target.closest("[data-genre]");
		if (genre) {
			data.query = genre.dataset.genre;
			data.filter = "genres";
			runSearch(data.query, "genres");
			return;
		}
		if (event.target.closest("#srch-retry-btn, #srch-mob-retry-btn"))
			runSearch();
		const artistChip = event.target.closest(".srch-artist-chip");
		if (artistChip) {
			rememberSearch();
			return;
		}
		const row = event.target.closest("[data-search-track]");
		if (row && event.target.closest("[data-track-like]")) {
			const track = data.results?.tracks?.find((item) => item.uuid === row.dataset.searchTrack);
			if (track) await toggleTrackLiked(track);
			return;
		}
		if (row && event.target.closest("[data-track-options]")) {
			const track = data.results?.tracks?.find((item) => item.uuid === row.dataset.searchTrack);
			if (track) showOptionsMenu(event.target.closest("[data-track-options]"), { ...buildTrackActions(track, { section: "search", anchorEl: event.target.closest("[data-track-options]") }) });
			return;
		}
		if (row && data.results?.tracks) {
			rememberSearch();
			store.player.loadQueue(
				data.results.tracks.map(toPlayerTrack),
				Number(row.dataset.searchIndex),
				`Search: ${data.query.trim()}`,
			);
		}
		const topCard = event.target.closest(".srch-top-card, .srch-mob-top-card");
		const topPlay = event.target.closest("#srch-top-play, #srch-mob-top-play");
		if (topPlay || (topCard && !topCard.classList.contains("srch-sk-card"))) {
			rememberSearch();
			const top = data.results?.topResult;
			if (top?.type === "Artist" && top.uuid) {
				viewNavigate("/profile", { identifier: top.uuid });
				return;
			}
			if (top?.uuid && data.results?.tracks?.length) {
				const index = data.results.tracks.findIndex(
					(track) => track.uuid === top.uuid,
				);
				store.player.loadQueue(
					data.results.tracks.map(toPlayerTrack),
					Math.max(index, 0),
					`Search: ${data.query.trim()}`,
				);
			}
		}
	});
	root.addEventListener("keydown", (event) => {
		if (
			event.key === "Escape" &&
			event.target.matches("#search-input, #search-input-mob")
		) {
			event.preventDefault();
			resetSearch();
			return;
		}
		if (
			event.key === "Enter" &&
			event.target.matches("#search-input, #search-input-mob") &&
			data.query.trim()
		) {
			suggestionsNode?.replaceChildren();
			if (suggestionsNode) suggestionsNode.hidden = true;
			runSearch();
			rememberSearch();
		}
	});
	root.addEventListener("focusout", (event) => {
		if (!event.target.matches("#search-input, #search-input-mob")) return;
		setTimeout(() => {
			if (!suggestionsNode?.contains(document.activeElement)) {
				suggestionsNode?.replaceChildren();
				if (suggestionsNode) suggestionsNode.hidden = true;
			}
		}, 0);
	});
	root.addEventListener("mousedown", (event) => {
		if (event.target.closest("[data-suggestion]")) event.preventDefault();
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
