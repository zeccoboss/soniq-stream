import { notificationService } from "@zecco/services/api/notification.service.js";

let timer = null;
let count = 0;
let activeRequest = null;
let refreshQueued = false;
let generation = 0;
const POLL_INTERVAL_MS = 10_000;

const publish = (next) => {
	if (next === count) return;
	count = next;
	window.dispatchEvent(new CustomEvent("notifications:unread", { detail: { count } }));
};

const fetchCount = async ({ queueIfBusy = false } = {}) => {
	if (activeRequest) {
		if (queueIfBusy) refreshQueued = true;
		return;
	}
	if (document.hidden || !navigator.onLine) return;
	const request = {};
	activeRequest = request;
	const startedAt = generation;
	try {
		const result = await notificationService.getUnreadCount();
		const next = Number(result?.count);
		if (startedAt === generation && Number.isFinite(next)) publish(Math.max(0, next));
	} catch {
		// Auth and network errors leave the last known count intact.
	} finally {
		if (activeRequest === request) activeRequest = null;
		if (refreshQueued) {
			refreshQueued = false;
			void fetchCount();
		}
	}
};

const onVisibility = () => { if (!document.hidden) void fetchCount(); };
const onFocus = () => { void fetchCount(); };

export const notificationPoller = {
	start() {
		if (timer) return;
		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("focus", onFocus);
		void fetchCount({ queueIfBusy: true });
		timer = setInterval(fetchCount, POLL_INTERVAL_MS);
	},
	stop() {
		if (timer) clearInterval(timer);
		generation += 1;
		timer = null;
		refreshQueued = false;
		document.removeEventListener("visibilitychange", onVisibility);
		window.removeEventListener("focus", onFocus);
		count = 0;
		window.dispatchEvent(new CustomEvent("notifications:unread", { detail: { count: 0 } }));
	},
	refresh() {
		return fetchCount({ queueIfBusy: true });
	},
	getCount() { return count; },
};
