import { showModal, hideModal } from "@zecco/components/Modal/Modal.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import { adminService } from "@zecco/services/api/admin.service.js";
import { router } from "@zecco/routes/router.js";
import { showActionSheet } from "@zecco/components/ActionSheet/ActionSheet.js";
import { bindAdminSearch } from "./admin.helpers.js";

/** Shared interaction layer for desktop and mobile admin views. */
export const adminEvents = (
	root,
	{ state, setState, loadMore, refreshAdmin, searchTab, queries },
) => {
	// AdminPage replaces children in the same root on each render.
	root?.__adminEventCleanup?.();
	if (!root) return;

	const searchCleanups = [];
	let updatedAt = null;
	const updateLabel = () => {
		const label = root.querySelector("[data-refresh-label]");
		if (!label || !root.__updatedAt) return;
		const mins = Math.floor((Date.now() - root.__updatedAt) / 60000);
		label.textContent = mins ? `Updated ${mins}m ago` : "Updated just now";
	};
	updateLabel(); // a re-render wipes the label, so restore it

	let refreshTimer = null;
	const refresh = async () => {
		hideModal();
		await setState("skeleton");
	};
	const runConfirmedAction = ({
		title,
		message,
		confirmLabel,
		type = "warning",
		successMessage,
		action,
	}) => {
		showModal({
			title,
			message,
			type,
			confirmLabel,
			onConfirm: async () => {
				try {
					const result = await action();
					toast({
						message:
							typeof successMessage === "function"
								? successMessage(result)
								: successMessage,
						type: "success",
					});
					await refresh();
				} catch (error) {
					toast({
						message:
							error?.message ?? "That action could not be completed.",
						type: "error",
					});
					hideModal();
				}
			},
		});
	};

	const handlers = {
		"refresh-admin": async (_uuid, _type, _reportUuid, button) => {
			const icon = button.querySelector("i");
			button.disabled = true;
			icon?.classList.add("spinning");
			try {
				const error = await refreshAdmin?.();
				if (error) throw error;
				root.__updatedAt = Date.now();
				updateLabel();
				if (!root.__refreshTimer)
					root.__refreshTimer = setInterval(updateLabel, 30000);
			} catch (error) {
				toast({
					message: error?.message ?? "Could not refresh admin data.",
					type: "error",
				});
			} finally {
				const currentButton = root.querySelector(
					'[data-action="refresh-admin"]',
				);
				currentButton && (currentButton.disabled = false);
				currentButton?.querySelector("i")?.classList.remove("spinning");
			}
		},
		"load-more": async (_uuid, _targetType, _reportUuid, button) => {
			const tab = button?.dataset.tab;
			if (!tab || !loadMore) return;
			button.disabled = true;
			button.textContent = "Loading…";
			try {
				await loadMore(tab);
			} catch (error) {
				button.disabled = false;
				button.textContent = "Load more";
				toast({
					message: error?.message ?? "Could not load more items.",
					type: "error",
				});
			}
		},
		"open-row-menu": (_uuid, _targetType, _reportUuid, button) => {
			const { kind, uuid, verified, banned } = button.dataset;
			if (!uuid || !["user", "track"].includes(kind)) return;
			const actions =
				kind === "user"
					? [
							{
								label: "View profile",
								icon: "bi-person",
								onClick: () => handlers["view-user"](uuid),
							},
							...(verified === "false"
								? [
										{
											label: "Verify email",
											icon: "bi-patch-check",
											onClick: () => handlers["verify-user"](uuid),
										},
									]
								: []),
							{
								label: banned === "true" ? "Unban" : "Ban",
								icon:
									banned === "true"
										? "bi-check-circle"
										: "bi-slash-circle",
								onClick: () =>
									handlers[banned === "true" ? "unban" : "ban"](uuid),
							},
							{
								label: "Delete",
								icon: "bi-trash",
								onClick: () => handlers["delete-user"](uuid),
							},
						]
					: [
							{
								label: "Play",
								icon: "bi-play",
								onClick: () => handlers["play-track"](uuid),
							},
							{
								label: "Remove",
								icon: "bi-trash",
								onClick: () => handlers["remove-track"](uuid),
							},
						];
			showActionSheet({
				title: kind === "user" ? "User actions" : "Track actions",
				actions,
			});
		},
		"view-user": (userId) => {
			if (userId) router.navigate(`/profile?identifier=${userId}`);
		},
		"verify-user": (uuid) => {
			if (!uuid) return;
			runConfirmedAction({
				title: "Verify this user's email?",
				message:
					"They will be able to sign in without confirming their email.",
				confirmLabel: "Verify",
				type: "success",
				successMessage: (result) => result?.message ?? "User verified.",
				action: () => adminService.verifyUser(uuid),
			});
		},
		ban: (userId) => {
			if (!userId) return;
			runConfirmedAction({
				title: "Ban this user?",
				message:
					"They will not be able to sign in until they are unbanned.",
				confirmLabel: "Ban user",
				type: "danger",
				successMessage: "User banned.",
				action: () => adminService.toggleUserStatus(userId),
			});
		},
		unban: (userId) => {
			if (!userId) return;
			runConfirmedAction({
				title: "Unban this user?",
				message: "They will be able to sign in again.",
				confirmLabel: "Unban user",
				type: "success",
				successMessage: "User unbanned.",
				action: () => adminService.toggleUserStatus(userId),
			});
		},
		"delete-user": (userId) => {
			if (!userId) return;
			runConfirmedAction({
				title: "Delete this user?",
				message:
					"This permanently deletes the account and cannot be undone.",
				confirmLabel: "Delete user",
				type: "danger",
				successMessage: "User deleted.",
				action: () => adminService.deleteUser(userId),
			});
		},
		"play-track": (trackId) => {
			if (trackId)
				toast({
					message: "Track playback from Admin is not available yet.",
					type: "info",
				});
		},
		"remove-track": (trackId) => {
			if (!trackId) return;
			runConfirmedAction({
				title: "Remove this track?",
				message: "The track will be permanently removed from the platform.",
				confirmLabel: "Remove track",
				type: "danger",
				successMessage: "Track removed.",
				action: () => adminService.deleteTrack(trackId),
			});
		},
		"view-report": (reportId) => {
			if (reportId)
				toast({
					message: "Report details are not available yet.",
					type: "info",
				});
		},
		"dismiss-report": (reportId) => {
			if (!reportId) return;
			runConfirmedAction({
				title: "Dismiss this report?",
				message:
					"This marks the report as dismissed without removing content.",
				confirmLabel: "Dismiss report",
				successMessage: "Report dismissed.",
				action: () =>
					adminService.updateReportStatus(reportId, "dismissed"),
			});
		},
		"remove-reported": (targetId, targetType, reportId) => {
			if (!targetId) return;
			const remove =
				targetType === "track"
					? () => adminService.deleteTrack(targetId)
					: targetType === "user"
						? () => adminService.deleteUser(targetId)
						: null;
			if (!remove) {
				toast({
					message: "This report has no removable target.",
					type: "warning",
				});
				return;
			}
			runConfirmedAction({
				title: "Remove reported content?",
				message: "This permanently removes the reported content.",
				confirmLabel: "Remove content",
				type: "danger",
				successMessage: "Reported content removed.",
				action: async () => {
					await remove();
					try {
						if (reportId)
							await adminService.updateReportStatus(
								reportId,
								"resolved",
							);
					} catch (error) {
						console.error(
							"[Admin] Could not resolve report after content removal:",
							error,
						);
					}
				},
			});
		},
	};

	const handleActionClick = (event) => {
		const button = event.target.closest("[data-action]");
		if (!button || !root.contains(button)) return;
		event.preventDefault();
		handlers[button.dataset.action]?.(
			button.dataset.uuid,
			button.dataset.targetType,
			button.dataset.reportUuid,
			button,
		);
	};
	const handleRetryClick = () => setState("skeleton");

	if (state === "content") {
		root.addEventListener("click", handleActionClick);
		[
			{
				tab: "users",
				input: "#admin-user-search, #admin-mob-user-search",
				list: "#admin-users-list, #admin-mob-users-list",
				row: ".admin-user-row",
			},
			{
				tab: "tracks",
				input: "#admin-track-search, #admin-mob-track-search",
				list: "#admin-tracks-list, #admin-mob-tracks-list",
				row: ".admin-track-row",
			},
		].forEach(({ tab, input: inputSel, list: listSel, row }) => {
			const input = root.querySelector(inputSel);
			const list = root.querySelector(listSel);
			if (!input || !list) return;

			const q = queries?.[tab] ?? "";
			input.value = q; // render rebuilt the input, so put the active query back

			if (q && !list.querySelector(row)) {
				const empty = document.createElement("p");
				empty.className = "admin-search-empty";
				empty.textContent = `No ${tab} match “${q}”.`; // textContent, never innerHTML
				list.insertAdjacentElement("afterend", empty);
			}

			let timer = null;
			const run = () => {
				const value = input.value.trim();
				if (value === (queries?.[tab] ?? "")) return;
				searchTab(tab, value)
					.then(() => {
						const fresh = root.querySelector(inputSel);
						if (fresh && fresh !== input) {
							fresh.focus();
							fresh.setSelectionRange(
								fresh.value.length,
								fresh.value.length,
							);
						}
					})
					.catch((e) =>
						toast({
							message: e?.message ?? "Search failed.",
							type: "error",
						}),
					);
			};
			const onInput = () => {
				clearTimeout(timer);
				timer = setTimeout(run, 350);
			};
			const onKeyDown = (e) => {
				if (e.key !== "Escape" || !input.value) return;
				input.value = "";
				clearTimeout(timer);
				run();
			};
			input.addEventListener("input", onInput);
			input.addEventListener("keydown", onKeyDown);
			searchCleanups.push(() => {
				clearTimeout(timer);
				input.removeEventListener("input", onInput);
				input.removeEventListener("keydown", onKeyDown);
			});
		});
	}

	const retryButton = root.querySelector(
		"#admin-retry-btn, #admin-mob-retry-btn",
	);
	if (state === "error" && retryButton)
		retryButton.addEventListener("click", handleRetryClick);

	root.__adminEventCleanup = () => {
		if (refreshTimer) clearInterval(refreshTimer);
		root.removeEventListener("click", handleActionClick);
		retryButton?.removeEventListener("click", handleRetryClick);
		searchCleanups.forEach((cleanup) => cleanup());
	};
};
