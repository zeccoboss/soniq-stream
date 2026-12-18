import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { DashboardDesktop } from "./DashboardDesktop.js";
import { DashboardMobile } from "./DashboardMobile.js";
import { dashboardEvents } from "@zecco/pages/Dashboard/dashboard.events.js";
import { store } from "@zecco/store/index.js";
import { router } from "@zecco/routes/router.js";
import { libraryService } from "@zecco/services/api/library.service.js";
import { toCoverUrl } from "@zecco/pages/Library/library.helpers.js";

/**
 * DashboardPage — Dashboard orchestrator
 *
 * Route:  /dashboard  (outlet: "main", guard: "auth")
 * Lazy loaded — heavy stats fetch only when user navigates here.
 *
 * State machine:
 *   skeleton → auth check → fetch → content | error
 *   error    → retry      → skeleton → content | error
 *
 * Data contract:
 *   user          { username, displayName, avatar, plan }
 *   stats         { plays, uploads, followers, likes }
 *   recentUploads [{ id, title, cover, plays, likes, genre, uploadedAt }]
 *   topTrack      { id, title, cover, plays, likes } | null
 *
 * @async
 * @param {Object} ctx
 * @returns {Promise<Element>}
 */
export const DashboardPage = async (ctx) => {
	const root = document.createElement("section");
	root.className = "dash-page";

	let state = "skeleton";
	let isMounted = true;
	let controller = null;

	const data = {
		user: store.auth.user ?? {},
		stats: {},
		recentUploads: [],
		topTrack: null,
	};

	const isMobile = mobileScreen.matches;
	const UI = isMobile ? DashboardMobile : DashboardDesktop;

	// ── Render ───────────────────────────────────────────────
	const render = async () => {
		if (!isMounted) return;
		const view = await UI({ state, ctx, data });
		root.replaceChildren(view);
		dashboardEvents(root, { state, setState, data });
	};

	// ── State updater ────────────────────────────────────────
	const setState = async (newState) => {
		state = newState;
		if (newState === "skeleton") {
			await loadData();
		} else {
			await render();
		}
	};

	// ── Data loader ──────────────────────────────────────────
	const loadData = async () => {
		try {
			if (!isMounted) return;

			state = "skeleton";
			await render();

			// Guard — router already blocks non-auth, but double-check
			if (!store?.auth.isLoggedIn || !store?.auth.user) {
				router.replace("/auth/login");
				return;
			}

			controller?.abort();
			controller = new AbortController();

			const [summaryResponse, uploadsResponse] = await Promise.all([
				libraryService.getSummary(controller.signal),
				libraryService.getSection("uploads", { page: 1, limit: 10 }, controller.signal),
			]);
			if (!isMounted) return;
			const summary = summaryResponse?.data ?? summaryResponse ?? {};
			const counts = summary.counts ?? {};
			const uploadsPage = uploadsResponse?.data ?? uploadsResponse ?? {};
			data.recentUploads = (uploadsPage.items ?? []).map((track) => ({
				...track,
				cover: toCoverUrl(track.cover),
				plays: track.playCount ?? 0,
				likes: null,
				uploadedAt: track.createdAt ?? null,
				genre: Array.isArray(track.genre) ? track.genre.join(", ") : track.genre,
			}));
			data.stats = {
				plays: counts.plays ?? 0,
				upload: counts.uploads ?? 0,
				followers: counts.followers ?? 0,
				likes: counts.liked ?? 0,
			};
			data.topTrack = [...data.recentUploads].sort((a, b) => b.plays - a.plays)[0] ?? null;

			if (!isMounted) return;

			// Refresh user from store in case it updated
			const currentUser = store?.auth.user ?? {};
			data.user = {
				...currentUser,
				avatar: currentUser.avatar ? toCoverUrl(currentUser.avatar) : null,
				plan: currentUser.plan ?? "Free",
			};

			state = "content";
			await render();
		} catch (err) {
			if (err?.name !== "AbortError" && isMounted) {
				console.error("[DashboardPage] Load error:", err);
				state = "error";
				await render();
			}
		}
	};

	// ── Store subscription ─────────────────────────────────────
	let unsubscribeAuth = null;
	const subscribeToAuth = () => {
		unsubscribeAuth = store.auth.on(
			"auth_store:auth_changed",
			async (user) => {
				if (!isMounted) return;
				if (!user) {
					router.replace("/auth/login");
					return;
				}

				// Update locally rendered user data and reload dashboard content
				data.user = {
					...user,
					avatar: user.avatar ? toCoverUrl(user.avatar) : null,
					plan: user.plan ?? "Free",
				};
				if (state === "content") {
					await render();
				} else {
					await loadData();
				}
			},
		);
	};

	// ── Boot ─────────────────────────────────────────────────
	subscribeToAuth();
	await loadData();

	// ── Lifecycle ────────────────────────────────────────────
	root.__onUnmount = () => {
		isMounted = false;
		controller?.abort();
		unsubscribeAuth?.();
	};

	return root;
};

export default DashboardPage;
