import { mobileScreen } from "@zecco/core/screen-break-points";
import { LibraryDesktop } from "./LibraryDesktop";
import { LibraryMobile } from "./LibraryMobile";
import { libraryEvents } from "@zecco/pages/Library/library.events";
import { libraryService } from "@zecco/services/api/library.service";
import { toast } from "@zecco/components/Toast/Toast";
import { store } from "@zecco/store/";
import { autoMarquee } from "@zecco/pages/Player/marquee.js";
import {
	LIBRARY_SECTIONS,
	renderSectionItems,
	renderPlaylistCard,
	renderPlaylistItemMobile,
} from "./library.helpers.js";
import "./Library.styles.css";
import { rememberLikedTracks } from "@zecco/helpers/track-like.js";

const PAGE_SIZE = 20;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const isAbort = (e) =>
	e?.name === "AbortError" ||
	e?.name === "CanceledError" ||
	e?.code === "ERR_CANCELED";

// summary count key → [id fragment used in the overview templates, noun]
const HERO_META = {
	liked: ["liked", "song"],
	uploads: ["upload", "track"],
	recent: ["recent", "song"],
	following: ["following", "artist"],
};

export const LibraryPage = async (ctx) => {
	const root = document.createElement("section");
	root.className = "library-page";

	// Router builds a fresh page per navigation, so the section is fixed per instance.
	// Unknown ?section= falls back to the overview.
	const requested = ctx?.query?.section ?? null;
	const section = LIBRARY_SECTIONS[requested] ? requested : null;
	const def = section ? LIBRARY_SECTIONS[section] : null;

	let state = "loading";
	let isMounted = true;
	let controller = null;
	const stopMarquees = autoMarquee(
		".lib-track-title, .lib-track-artist, .lib-playlist-title",
		root,
	);

	let summary = null; // overview only: { counts, playlists }
	let items = []; // section only: grows as pages load
	let paging = { page: 1, hasNext: false, loading: false };

	const isMobile = () => mobileScreen.matches;
	const UI = () => (isMobile() ? LibraryMobile : LibraryDesktop);

	const request = (fn) => {
		controller?.abort();
		controller = new AbortController();
		return fn(controller.signal);
	};

	// ── Hydration ────────────────────────────────────────
	const hydrateOverview = (view) => {
		const { counts, playlists } = summary;

		for (const [key, [idPart, noun]] of Object.entries(HERO_META)) {
			const text = plural(counts[key] ?? 0, noun);
			for (const el of view.querySelectorAll(
				`#lib-${idPart}-meta, #lib-${idPart}-meta-mobile`,
			)) {
				el.textContent = text;
			}
		}

		const grid = view.querySelector("#lib-playlist-grid");
		if (grid) {
			const addCard = grid.querySelector(".lib-playlist-card--add");
			grid.innerHTML =
				playlists.map(renderPlaylistCard).join("") +
				(addCard ? addCard.outerHTML : "");
		}
		const listMobile = view.querySelector("#lib-playlist-list-mobile");
		if (listMobile) {
			listMobile.innerHTML = playlists.length
				? playlists.map(renderPlaylistItemMobile).join("")
				: `<p class="lib-empty-sub">No playlists created yet.</p>`;
		}
	};

	const syncLoadMore = () => {
		const wrap = root.querySelector("[data-lib-more]");
		if (!wrap) return;
		wrap.hidden = !paging.hasNext;
		const btn = wrap.querySelector("#lib-load-more");
		if (btn) {
			btn.disabled = paging.loading;
			btn.textContent = paging.loading ? "Loading…" : "Load more";
		}
	};

	const hydrateSection = (view) => {
		const list = view.querySelector("[data-lib-list]");
		if (!list) return;
		list.innerHTML = items.length
			? renderSectionItems(def, items, isMobile())
			: `<p class="lib-empty-sub">${def.empty}</p>`;
		syncLoadMore();
	};

	// ── Local updates (no refetch) ───────────────────────
	const addPlaylistLocally = (playlist) => {
		if (def) {
			items = [playlist, ...items];
		} else if (summary) {
			summary.playlists = [playlist, ...summary.playlists].slice(0, 7);
			summary.counts.playlists += 1;
		}
		state = "content";
		render();
	};

	const removePlaylistLocally = (uuid) => {
		if (def) {
			items = items.filter((playlist) => playlist.uuid !== uuid);
			root.querySelector(`[data-playlist-uuid="${uuid}"]`)?.remove();
			if (!items.length) hydrateSection(root);
		} else if (summary) {
			summary.playlists = summary.playlists.filter((playlist) => playlist.uuid !== uuid);
			summary.counts.playlists = Math.max(0, summary.counts.playlists - 1);
			const card = root.querySelector(`[data-playlist-uuid="${uuid}"]`);
			card?.remove();
		}
	};

	const removeItemLocally = (uuid) => {
		items = items.filter((t) => t.uuid !== uuid);
		root.querySelector(`[data-track-uuid="${uuid}"]`)?.remove();
		if (!items.length) hydrateSection(root);
	};

	// ── Render ───────────────────────────────────────────
	const render = async () => {
		if (!isMounted) return;
		const view = await UI()({ state, section, ctx });
		root.replaceChildren(view);

		if (state === "content")
			def ? hydrateSection(view) : hydrateOverview(view);

		libraryEvents(view, {
			section,
			getItems: () => items,
			onPlaylistCreated: addPlaylistLocally,
			onPlaylistRemoved: removePlaylistLocally,
			onTrackRemoved: removeItemLocally,
			onRefresh: load,
		});
		view.querySelector("#lib-load-more")?.addEventListener("click", loadMore);
		view
			.querySelector("#lib-retry-btn, #lib-retry-btn-mobile")
			?.addEventListener("click", load);
	};

	// ── Data ─────────────────────────────────────────────
	async function load() {
		if (!isMounted) return;
		if (!store?.auth?.isLoggedIn) {
			state = "auth";
			await render();
			return;
		}

		state = "loading";
		await render();

		try {
			if (def) {
				const res = await request((signal) =>
					libraryService.getSection(
						def.endpoint,
						{ page: 1, limit: PAGE_SIZE },
						signal,
					),
				);
				const page = res?.data ?? res ?? {};
				items = page.items ?? [];
				if (section === "liked") rememberLikedTracks(items);
				paging = { page: 1, hasNext: !!page.hasNextPage, loading: false };
				state = "content"; // a section always shows its own empty message
			} else {
				const res = await request((signal) =>
					libraryService.getSummary(signal),
				);
				summary = res?.data ?? res;
				const total = Object.values(summary.counts).reduce(
					(a, b) => a + b,
					0,
				);
				state = total > 0 ? "content" : "empty";
			}
			await render();
		} catch (error) {
			if (isAbort(error) || !isMounted) return;
			console.error("[LibraryPage] Load error:", error);
			state =
				error?.status === 401 || error?.status === 403 ? "auth" : "error";
			await render();
		}
	}

	async function loadMore() {
		if (!def || paging.loading || !paging.hasNext) return;
		const requestedPage = Math.floor(items.length / PAGE_SIZE) + 1;
		paging.loading = true;
		syncLoadMore();

		try {
			const res = await request((signal) =>
				libraryService.getSection(
					def.endpoint,
					{ page: requestedPage, limit: PAGE_SIZE },
					signal,
				),
			);
			const page = res?.data ?? res ?? {};
			const fresh = (page.items ?? []).filter(
				(item) => !items.some((existing) => existing.uuid === item.uuid),
			);
			if (section === "liked") rememberLikedTracks(fresh);
			const start = items.length;

			items = [...items, ...fresh];
			paging = {
				page: requestedPage,
				hasNext: !!page.hasNextPage,
				loading: false,
			};

			root
				.querySelector("[data-lib-list]")
				?.insertAdjacentHTML(
					"beforeend",
					renderSectionItems(def, fresh, isMobile(), start),
				);
		} catch (error) {
			paging.loading = false;
			if (!isAbort(error) && isMounted)
				toast({ message: "Couldn't load more", type: "error" });
		}
		syncLoadMore();
	}

	load();
	const onLibraryInvalidate = () => {
		if (isMounted && section === "upload") load();
	};
	window.addEventListener("library:invalidate", onLibraryInvalidate);

	root.__onUnmount = () => {
		isMounted = false;
		stopMarquees();
		window.removeEventListener("library:invalidate", onLibraryInvalidate);
		controller?.abort();
	};

	return root;
};
