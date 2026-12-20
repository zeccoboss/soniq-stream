import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { NotificationDesktop } from "./NotificationDesktop.js";
import { NotificationMobile } from "./NotificationMobile.js";
import { notificationEvents } from "./notification.events.js";
import { notificationService } from "@zecco/services/api/notification.service.js";
import { store } from "@zecco/store/index.js";

const POLL_INTERVAL_MS = 30_000;

const getNotificationItems = (response) =>
	Array.isArray(response?.data)
		? response.data
		: Array.isArray(response?.data?.items)
			? response.data.items
			: [];

const getNextCursor = (response) =>
	response?.nextCursor ?? response?.data?.nextCursor ?? null;

/**
 * NotificationPage — orchestrator
 *
 * Route: /notifications (outlet: "main")
 *
 * State machine:
 *   skeleton → initial fetch in flight
 *   auth     → not logged in
 *   empty    → logged in, zero notifications
 *   content  → has notifications
 *   error    → fetch failed
 *
 * Polling: while the tab is visible, re-fetch the first page every 30s
 * to catch new notifications without a hard refresh. Paused via the
 * Page Visibility API so it doesn't run in background tabs.
 *
 * @async
 * @param {Object} ctx - Router context
 * @returns {Promise<Element>}
 */
export const NotificationPage = async (ctx) => {
	const root = document.createElement("section");
	root.className = "notification-page-root";

	let state = "skeleton";
	let notifications = [];
	let nextCursor = null;
	let isLoadingMore = false;
	let isMounted = true;
	let pollTimer = null;

	const isMobile = mobileScreen.matches;
	const UI = isMobile ? NotificationMobile : NotificationDesktop;

	// ── Render ───────────────────────────────────────────────
	const render = async () => {
		if (!isMounted) return;
		const scrollContainer = root.querySelector(".notif-mob-scroll, .notif-list");
		const scrollTop = scrollContainer?.scrollTop ?? 0;
		const view = await UI({
			state,
			notifications,
			hasNextPage: !!nextCursor,
			isLoadingMore,
			ctx,
		});
		root.replaceChildren(view);
		const nextScrollContainer = root.querySelector(".notif-mob-scroll, .notif-list");
		if (nextScrollContainer && scrollTop) nextScrollContainer.scrollTop = scrollTop;
		notificationEvents(root, {
			notifications,
			setState,
			updateNotification,
			markAllRead,
			loadMore,
			hasNextPage: !!nextCursor,
			isLoadingMore,
		});
	};

	const setState = async (newState) => {
		state = newState;
		if (newState === "skeleton") await fetchInitial();
		else await render();
	};

	// ── Local state mutation (optimistic mark-as-read) ────────
	const updateNotification = (uuid, patch) => {
		const idx = notifications.findIndex((n) => n.uuid === uuid);
		if (idx === -1) return;
		notifications[idx] = { ...notifications[idx], ...patch };
		const count = notifications.filter((item) => !item.isRead).length;
		window.dispatchEvent(
			new CustomEvent("notifications:unread", { detail: { count } }),
		);
		void render();
	};
	const dispatchUnread = async () => {
		try {
			const result = await notificationService.getUnreadCount();
			window.dispatchEvent(new CustomEvent("notifications:unread", { detail: { count: Number(result?.count) || 0 } }));
		} catch {}
	};
	const markAllRead = () => {
		notifications = notifications.map((n) => n.isRead ? n : { ...n, isRead: true });
		window.dispatchEvent(
			new CustomEvent("notifications:unread", { detail: { count: 0 } }),
		);
		void render();
	};

	// ── Data fetching ──────────────────────────────────────────
	const fetchInitial = async () => {
		state = "skeleton";
		await render();

		try {
			const res = await notificationService.getNotifications({ limit: 20 });
			if (!isMounted) return;

			notifications = getNotificationItems(res);
			nextCursor = getNextCursor(res);
			state = notifications.length ? "content" : "empty";
			void dispatchUnread();
		} catch (err) {
			if (!isMounted) return;
			state = "error";
		}
		await render();
	};

	const loadMore = async () => {
		if (!nextCursor || isLoadingMore) return;
		isLoadingMore = true;
		await render();

		try {
			const res = await notificationService.getNotifications({
				cursor: nextCursor,
				limit: 20,
			});
			if (!isMounted) return;

			const byUuid = new Map(notifications.map((item) => [item.uuid, item]));
			for (const item of getNotificationItems(res)) byUuid.set(item.uuid, item);
			notifications = [...byUuid.values()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
			nextCursor = getNextCursor(res);
		} catch {
			// Load-more failures are silent — the button just stays available to retry.
		} finally {
			isLoadingMore = false;
			if (isMounted) await render();
		}
	};

	// ── Background poll for new notifications ──────────────────
	// Refreshes the first page only, while the tab is visible.
	// Preserves already-read local state for items still present.
	const pollForNew = async () => {
		if (document.hidden || state === "error") return;
		try {
			const res = await notificationService.getNotifications({ limit: 20 });
			const items = getNotificationItems(res);
			if (!isMounted) return;

			const incoming = new Map(items.map((n) => [n.uuid, n]));
			let changed = false;
			const merged = notifications.map((item) => {
				const fresh = incoming.get(item.uuid);
				if (!fresh) return item;
				incoming.delete(item.uuid);
				if (item.isRead === fresh.isRead) return item;
				changed = true;
				return { ...item, isRead: fresh.isRead };
			});
			const additions = [...incoming.values()];
			if (additions.length) changed = true;
			if (!changed) return;
			notifications = [...additions, ...merged].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
			state = notifications.length ? "content" : "empty";
			await render();
		} catch {
			// Silent — a failed background poll shouldn't disrupt the page.
		}
	};

	const startPolling = () => {
		pollTimer = setInterval(pollForNew, POLL_INTERVAL_MS);
	};

	// ── Boot ─────────────────────────────────────────────────
	if (!store.auth?.isLoggedIn) {
		state = "auth";
		await render();
	} else {
		await fetchInitial();
		startPolling();
	}

	// ── Lifecycle ────────────────────────────────────────────
	root.__onUnmount = () => {
		isMounted = false;
		if (pollTimer) clearInterval(pollTimer);
	};

	return root;
};
