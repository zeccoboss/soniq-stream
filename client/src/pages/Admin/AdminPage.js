import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { AdminDesktop } from "./AdminDesktop.js";
import { AdminMobile } from "./AdminMobile.js";
import { adminEvents } from "@zecco/pages/Admin/admin.events.js";
import { store } from "@zecco/store/index.js";
import { router } from "@zecco/routes/router.js";
import { adminService } from "@zecco/services/api/admin.service.js";
import { getMediaUrl } from "./admin.helpers.js";

const normalizeUser = (user) => ({
	...user,
	avatar: getMediaUrl(user?.avatar),
	isVerified: user?.isVerified ?? user?.verified ?? false,
	isActive: user?.isActive ?? true,
	isBanned: user?.isActive === false,
	joinedAt: user?.joinedAt ?? user?.createdAt ?? null,
});

const normalizeTrack = (track) => ({
	...track,
	cover: getMediaUrl(track?.cover),
	plays: track?.plays ?? track?.playCount ?? 0,
	uploadedAt: track?.uploadedAt ?? track?.createdAt ?? null,
	genre: Array.isArray(track?.genre) ? track.genre.join(", ") : track?.genre,
});
const normalizeReport = (report) => ({
	...report,
	reportedBy:
		report?.reportedBy?.username ?? report?.reportedBy ?? "Deleted user",
	targetUuid: report?.targetUuid ?? report?.targetId?.uuid ?? "",
	targetType: String(
		report?.targetType ?? report?.target?.type ?? "",
	).toLowerCase(),
});
const normalizeItems = (tab, items = []) =>
	items.map(
		tab === "users"
			? normalizeUser
			: tab === "tracks"
				? normalizeTrack
				: normalizeReport,
	);

/**
 * AdminPage — Admin control panel orchestrator
 *
 * Route:  /admin?tab=overview|users|tracks|reports
 * Outlet: "main"
 * Guard:  "admin" — router blocks non-admins before this runs
 *
 * Tab routing:
 *   ctx.query.tab drives which tab renders.
 *   Tab links use router.navigate() — each tab is a URL change
 *   so browser back/forward works across tabs.
 *
 * State machine:
 *   skeleton → fetch → content | error
 *   error    → retry → skeleton → content | error
 *
 * Data contract:
 *   platformStats  { totalUsers, totalTracks, activePublicPlaylists, serverStatus, platformVersion }
 *   recentUsers    [{ uuid, username, avatar, isVerified, isActive, createdAt }]   — overview preview slice
 *   recentTracks   [{ uuid, title, artist, cover, genre, playCount, visibility, createdAt }] — overview preview slice
 *   recentReports  [{ uuid, targetType, reason, status, reportedBy, createdAt }]   — overview preview slice
 *   users          { list: [...], nextCursor, hasNextPage }  — full paginated tab
 *   tracks         { list: [...], nextCursor, hasNextPage }  — full paginated tab
 *   reports        { list: [...], nextCursor, hasNextPage }  — full paginated tab
 *
 * @async
 * @param {Object} ctx
 * @returns {Promise<Element>}
 */
const AdminPage = async (ctx) => {
	const root = document.createElement("section");
	root.className = "admin-page";

	let state = "skeleton";
	let isMounted = true;
	let controller = null;
	const queries = { users: "", tracks: "" };
	const requestVersions = { users: 0, tracks: 0 };

	let data = {
		platformStats: {},
		recentUsers: [],
		recentTracks: [],
		recentReports: [],
		users: { list: [], nextCursor: null, hasNextPage: false },
		tracks: { list: [], nextCursor: null, hasNextPage: false },
		reports: { list: [], nextCursor: null, hasNextPage: false },
	};

	const isMobile = mobileScreen.matches;
	const UI = isMobile ? AdminMobile : AdminDesktop;

	// ── Render ───────────────────────────────────────────────
	const render = async () => {
		if (!isMounted) return;
		const view = await UI({ state, ctx, data });
		root.replaceChildren(view);
		adminEvents(root, {
			state,
			setState,
			ctx,
			loadMore,
			refreshAdmin,
			searchTab,
			queries,
		});
	};
	// const render = async () => {
	// 	if (!isMounted) return;
	// 	const view = await UI({ state, ctx, data });
	// 	root.replaceChildren(view); // ← skeleton actually gets mounted here, successfully
	// 	adminEvents(root, { state, setState, ctx, loadMore }); // ← if this throws, everything after dies
	// };

	// ── State updater ────────────────────────────────────────
	const setState = async (newState) => {
		state = newState;
		if (newState === "skeleton") {
			await loadData();
		} else {
			await render();
		}
	};

	// ── Load more (cursor pagination within a tab) ────────────
	const loadMore = async (tab) => {
		const bucket = data[tab];
		if (!bucket || !bucket.hasNextPage || !isMounted) return;

		try {
			const { signal } = controller ?? {};
			const fetchers = {
				users: () =>
					adminService.getUsers({
						cursor: bucket.nextCursor,
						q: queries.users,
						signal,
					}),
				tracks: () =>
					adminService.getTracks({
						cursor: bucket.nextCursor,
						q: queries.tracks,
						signal,
					}),
				reports: () =>
					adminService.getReports({ cursor: bucket.nextCursor, signal }),
			};

			const res = await fetchers[tab]?.();
			if (!res || !isMounted) return;

			data[tab] = {
				list: [...bucket.list, ...normalizeItems(tab, res.data)],
				nextCursor: res.nextCursor ?? null,
				hasNextPage: res.hasNextPage ?? false,
			};

			await render();
		} catch (err) {
			if (err?.status !== 499)
				console.error("[AdminPage] loadMore error:", err);
		}
	};

	const searchTab = async (tab, query) => {
		queries[tab] = query.trim();
		data[tab] = { list: [], nextCursor: null, hasNextPage: false };
		const version = ++requestVersions[tab];
		try {
			const res =
				tab === "users"
					? await adminService.getUsers({ q: queries.users })
					: await adminService.getTracks({ q: queries.tracks });
			if (!isMounted || version !== requestVersions[tab]) return;
			data[tab] = {
				list: normalizeItems(tab, res?.data),
				nextCursor: res?.nextCursor ?? null,
				hasNextPage: res?.hasNextPage ?? false,
			};
			await render();
		} catch (error) {
			if (version === requestVersions[tab] && isMounted) throw error;
		} finally {
			if (version === requestVersions[tab])
				root
					.querySelector(`#admin-${tab}-list, #admin-mob-${tab}-list`)
					?.classList.remove("is-loading");
		}
	};

	const refreshAdmin = async () => {
		const tab = ctx?.query?.tab ?? "overview";
		if (tab !== "overview")
			data[tab] = { list: [], nextCursor: null, hasNextPage: false };
		return loadData();
	};

	// ── Data loader ──────────────────────────────────────────
	const loadData = async () => {
		try {
			if (!isMounted) return;

			state = "skeleton";
			await render();

			// Double-check admin status — router guard should catch this
			// but a belt-and-suspenders check never hurts
			const currentUser = store?.auth?.user;
			const isAdmin =
				currentUser?.isAdmin === true ||
				currentUser?.roles?.some(
					(role) => String(role).toLowerCase() === "admin",
				);
			if (!store?.auth?.isLoggedIn || !currentUser || !isAdmin) {
				router.replace("/auth/login");
				return;
			}

			controller?.abort();
			controller = new AbortController();
			const { signal } = controller;

			const tab = ctx?.query?.tab ?? "overview";

			if (tab === "overview") {
				// One aggregate call — cheap preview slices of everything, no per-tab pagination needed here
				const res = await adminService.getOverview({ signal });
				const overview = res?.data ?? {};

				// console.log("[AdminPage] Overview data:", res);

				data.platformStats = overview.stats ?? {};
				data.recentUsers = (overview.recentUsers ?? []).map(normalizeUser);
				data.recentTracks = (overview.recentTracks ?? []).map(
					normalizeTrack,
				);
				data.recentReports = normalizeItems(
					"reports",
					overview.recentReports,
				);
				data.users = { list: [], nextCursor: null, hasNextPage: false };
				data.tracks = { list: [], nextCursor: null, hasNextPage: false };
				data.reports = { list: [], nextCursor: null, hasNextPage: false };
			} else {
				// Individual tabs fetch their own full, paginated dataset on demand
				const fetchers = {
					users: () => adminService.getUsers({ q: queries.users, signal }),
					tracks: () =>
						adminService.getTracks({ q: queries.tracks, signal }),
					reports: () => adminService.getReports({ signal }),
				};

				const res = await fetchers[tab]?.();
				if (res) {
					data[tab] = {
						list: normalizeItems(tab, res.data),
						nextCursor: res.nextCursor ?? null,
						hasNextPage: res.hasNextPage ?? false,
					};
				}

				// console.log("[AdminPage] Tab data:", tab, data[tab]);

				// Stats stay visible regardless of which tab is active (e.g. a persistent header)
				if (!data.platformStats?.totalUsers) {
					const statsRes = await adminService.getStats({ signal });
					data.platformStats = statsRes?.data ?? {};
				}
			}

			if (!isMounted) return;

			state = "content";
			await render();
		} catch (err) {
			if (err?.name !== "AbortError" && isMounted) {
				console.error("[AdminPage] Load error:", err);
				state = "error";
				await render();
				return err;
			}
			return null;
		}
	};

	// ── Boot ─────────────────────────────────────────────────
	await loadData();

	// ── Lifecycle ────────────────────────────────────────────
	root.__onUnmount = () => {
		isMounted = false;
		controller?.abort();
		root.__adminEventCleanup?.();
		if (root.__refreshTimer) {
			clearInterval(root.__refreshTimer);
			root.__refreshTimer = null;
		}
	};

	return root;
};

export default AdminPage;
