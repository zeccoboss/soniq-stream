import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { ProfileDesktop } from "./ProfileDesktop.js";
import { ProfileMobile } from "./ProfileMobile.js";
import { profileEvents } from "@zecco/pages/Profile/profile.events.js";
import { store } from "@zecco/store/index.js";
import { profileService } from "@zecco/services/api/profile.service.js";
import { libraryService } from "@zecco/services/api/library.service.js";
import { toPlayerTrack } from "@zecco/pages/Library/library.helpers.js";

/**
 * ProfilePage — Profile orchestrator
 *
 * Route: /profile/:username  (outlet: "main")
 *
 * Two modes:
 *   Own profile  → ctx.params.username matches store?.auth.user.username
 *                  isOwner = true — shows edit buttons, liked tab
 *   Other profile → viewing someone else's page
 *                  isOwner = false — shows follow button only
 *
 * State machine:
 *   skeleton → auth check → auth | fetch → content | error
 *   error    → retry      → skeleton → content | error
 *
 * @async
 * @param {Object} ctx - Router context { params: { username } }
 * @returns {Promise<Element>}
 */
export const ProfilePage = async (ctx) => {
	const root = document.createElement("section");
	root.className = "profile-page";

	let state = "skeleton";
	let isMounted = true;
	let controller = null;

	// ── Data container ───────────────────────────────────────
	// Passed into Desktop/Mobile on every render.
	// Events file can update this via setData() when e.g.
	// follow button is clicked and follower count changes.
	let data = {
		user: {},
		isOwner: false,
		tracks: [],
		likedTracks: [],
		playlists: [],
	};
	root.__uploadTracks = [];
	root.__likedTracks = [];
	const syncTracks = (target, tracks = []) => {
		target.splice(0, target.length, ...tracks);
	};

	const isMobile = mobileScreen.matches;
	const UI = isMobile ? ProfileMobile : ProfileDesktop;

	// ── Render ───────────────────────────────────────────────
	const render = async () => {
		if (!isMounted) return;
		syncTracks(root.__uploadTracks, data.tracks ?? []);
		syncTracks(root.__likedTracks, data.likedTracks ?? []);
		root.__profileData = data;
		const view = await UI({ state, ctx, data });
		root.replaceChildren(view);
		profileEvents(root, { state, data, setState, setData, refreshProfile: loadData });
	};

	// ── State updater ────────────────────────────────────────
	const setState = async (newState) => {
		state = newState;
		if (newState === "skeleton") {
			loadData();
		} else {
			await render();
		}
	};

	// ── Data updater ─────────────────────────────────────────
	// Lets the events file patch data without a full reload.
	// e.g. after follow: setData({ user: { ...user, followersCount: n } })
	const setData = async (updates) => {
		data = { ...data, ...updates };
		await render();
	};

	const loadData = async () => {
		try {
			if (!isMounted) return;

			state = "skeleton";
			await render();

			const currentUser = store?.auth.user;
			const targetIdentifier =
				ctx?.params?.username ?? ctx?.query?.identifier ?? currentUser?.uuid;
			if (!targetIdentifier) {
				state = "auth";
				await render();
				return;
			}

			const isViewMode = ctx?.query?.view === true; // router auto-coerces "true"/"false" to real booleans

			controller?.abort();
			controller = new AbortController();

			const res = await profileService.getProfile(targetIdentifier, {
				signal: controller.signal,
			});
			if (!isMounted) return;

			const profile = res?.data?.data ?? res?.data;
			if (!profile) {
				state = "error";
				await render();
				return;
			}

			const identity = profile.identity ?? profile.user ?? {};
			const stats = profile.stats ?? {};
			const viewer = profile.viewer ?? {};
			const content = profile.content ?? {};
			data = {
				user: {
					uuid: identity.uuid,
					username: identity.username,
					displayName: identity.displayName ?? identity.fullname ?? identity.username,
					bio: identity.bio,
					visibility: identity.visibility ?? profile.visibility,
					avatar: identity.avatar
						? (typeof identity.avatar === "string" ? { url: identity.avatar } : identity.avatar)
						: null,
					banner: identity.banner
						? (typeof identity.banner === "string" ? { url: identity.banner } : identity.banner)
						: null,
					followingCount: stats.followingCount,
					followersCount: stats.followersCount,
					uploadsCount: stats.totalUploads,
					createdAt: identity.createdAt ?? null,
				},
				isOwner: viewer.isOwnProfile ?? false,
				restricted: !viewer.isOwnProfile && profile.restricted === true,
				isFollowingViewer: viewer.isFollowing ?? false,
				isViewMode, // NEW — drives back button, tells the sidebar (once patched) to leave nav alone
				tracks: content.publicTracks ?? profile.tracks ?? [],
				playlists: content.publicPlaylists ?? profile.playlists ?? [],
			};

			state = "content";
			await render();
			if (data.isOwner) {
				const signal = controller.signal;
				void (async () => {
					try {
						const likedResponse = await libraryService.getSection(
							"liked",
							{ page: 1, limit: 50 },
							signal,
						);
						if (!isMounted || signal.aborted) return;
						const items = likedResponse?.data?.items ?? likedResponse?.items ?? [];
						const likedTracks = items.map((item) => {
							const playerTrack = toPlayerTrack(item);
							return {
								...playerTrack,
								cover: {
									...(item.cover && typeof item.cover === "object" ? item.cover : {}),
									url: playerTrack.coverUrl,
								},
								artist:
									item.artist ??
									item.user?.displayName ??
									item.user?.username ??
									"Unknown artist",
							};
						});
						await setData({ likedTracks });
					} catch {
						if (!isMounted || signal.aborted) return;
						await setData({ likedTracks: [] });
					}
				})();
			}
		} catch (err) {
			if (err?.name !== "AbortError" && isMounted) {
				console.error("[ProfilePage] Load error:", err);
				state = "error";
				await render();
			}
		}
	};

	// ── Boot ─────────────────────────────────────────────────
	loadData();

	// ── Lifecycle ────────────────────────────────────────────
	root.__onUnmount = () => {
		isMounted = false;
		controller?.abort();
	};

	return root;
};
