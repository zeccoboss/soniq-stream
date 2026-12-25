import { notificationService } from "@zecco/services/api/notification.service.js";
import { router } from "@zecco/routes/router.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import { resolveNotificationLink } from "./notification.helpers.js";
import { trackService } from "@zecco/services/api/track.service.js";
import { store } from "@zecco/store/index.js";
import { toPlayerTrack } from "@zecco/pages/Library/library.helpers.js";
import { notificationPoller } from "@zecco/services/notification.poller.js";

/**
 * notificationEvents — wires interactions for both Desktop and Mobile views.
 * Delegated listeners on `root` so they survive re-renders without rebinding.
 *
 * @param {Element} root
 * @param {Object} ctx
 * @param {Array}   ctx.notifications
 * @param {Function} ctx.setState           - (state, extra?) => void, re-renders
 * @param {Function} ctx.updateNotification - (uuid, patch) => void, local state mutation
 * @param {Function} ctx.loadMore           - () => Promise<void>
 * @param {boolean}  ctx.hasNextPage
 * @param {boolean}  ctx.isLoadingMore
 */
export const notificationEvents = (
	root,
	{
		notifications,
		setState,
		updateNotification,
		markAllRead,
		loadMore,
		hasNextPage,
		isLoadingMore,
	},
) => {
	// ── Mark all as read ─────────────────────────────────────
	const markAllBtn = root.querySelector("[data-notif-mark-all]");
	markAllBtn?.addEventListener("click", async () => {
		markAllBtn.disabled = true;
		try {
			await notificationService.markAllAsRead();
			markAllRead();
		} catch (err) {
			toast({
				message: err.message || "Couldn't mark notifications as read.",
				type: "error",
			});
		} finally {
			markAllBtn.disabled = false;
		}
	});

	// ── Click a notification row ─────────────────────────────
	root.querySelectorAll("[data-notif-uuid]").forEach((row) => {
		row.addEventListener("click", async () => {
			const uuid = row.dataset.notifUuid;
			const notif = notifications.find((n) => n.uuid === uuid);
			if (!notif) return;

			if (!notif.isRead) {
				updateNotification(uuid, { isRead: true }); // optimistic
				notificationService.markAsRead(uuid).then(() => {
					void notificationPoller.refresh();
				}).catch(() => {
					updateNotification(uuid, { isRead: false }); // revert on failure
					void notificationPoller.refresh();
				});
			}

			const link = resolveNotificationLink(notif);
			if (link?.type === "route") router.navigate(link.to);
			if (link?.type === "play-track") {
				try {
					const response = await trackService.getTrackByUuid(link.uuid);
					const track = response?.data ?? response;
					if (!track || track.isPrivate || track.isDeleted || track.status === "deleted" || track.status === "private") throw { status: 404 };
					store.player.ensureAudioContext();
					store.player.loadQueue([toPlayerTrack(track)], 0, "Notifications");
				} catch (err) {
					if (err?.status === 404 || err?.response?.status === 404) toast({ message: "This track is no longer available", type: "error" });
					else toast({ message: "Couldn't play this track", type: "error" });
				}
			}
		});
	});

	// ── Load more ─────────────────────────────────────────────
	const loadMoreBtn = root.querySelector("[data-notif-load-more]");
	loadMoreBtn?.addEventListener("click", async () => {
		if (isLoadingMore) return;
		await loadMore();
	});

	// ── Retry (error state) ───────────────────────────────────
	root.querySelector("[data-notif-retry]")?.addEventListener("click", () => {
		setState("skeleton");
	});
};
