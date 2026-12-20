import { notificationService } from "@zecco/services/api/notification.service.js";

let timer = null;
let count = 0;
let requestInFlight = false;
let generation = 0;

const publish = (next) => {
	if (next === count) return;
	count = next;
	window.dispatchEvent(new CustomEvent("notifications:unread", { detail: { count } }));
};

const fetchCount = async () => {
	if (requestInFlight || document.hidden || !navigator.onLine) return;
	requestInFlight = true;
	const startedAt = generation;
	try {
		const result = await notificationService.getUnreadCount();
		const next = Number(result?.count);
		if (startedAt === generation && Number.isFinite(next)) publish(Math.max(0, next));
	} catch {
		// Auth and network errors leave the last known count intact.
	} finally {
		requestInFlight = false;
	}
};

const onVisibility = () => { if (!document.hidden) void fetchCount(); };
const onFocus = () => { void fetchCount(); };

export const notificationPoller = {
	start() {
		if (timer) return;
		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("focus", onFocus);
		void fetchCount();
		timer = setInterval(fetchCount, 30_000);
	},
	stop() {
		if (timer) clearInterval(timer);
		generation += 1;
		timer = null;
		document.removeEventListener("visibilitychange", onVisibility);
		window.removeEventListener("focus", onFocus);
		requestInFlight = false;
		count = 0;
		window.dispatchEvent(new CustomEvent("notifications:unread", { detail: { count: 0 } }));
	},
	refresh() { return fetchCount(); },
	getCount() { return count; },
};
