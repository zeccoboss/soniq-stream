import { store } from "@zecco/store/index.js";

export const dashboardEvents = (root, { setState, data }) => {
	// Retry handler for dashboard error state
	const retryButtons = root.querySelectorAll(
		"#dash-retry-btn, #dash-mob-retry-btn",
	);
	retryButtons.forEach((button) => {
		button.addEventListener("click", async () => {
			await setState("skeleton");
		});
	});

	// Play an upload directly; playback stays in the mini player until opened.
	if (!root.dataset.playActionsBound) {
		root.dataset.playActionsBound = "true";
		root.addEventListener("click", (event) => {
		const playButton = event.target.closest(".dash-top-play");
		const row = event.target.closest(".dash-table-row, .dash-track-row");
		if (!playButton && !row) return;
		if (event.target.closest(".dash-row-more")) return;
		event.preventDefault();
		const uuid = row?.dataset.uuid ?? data?.topTrack?.uuid;
		const track = [...(data?.recentUploads ?? [])].find((item) => item.uuid === uuid) ?? data?.topTrack;
		if (track) store.player.loadTrack(track);
		});
	}

	// Track row action buttons (placeholder for future expansion)
	const rowActionButtons = root.querySelectorAll(".dash-row-more");
	rowActionButtons.forEach((button) => {
		button.addEventListener("click", (event) => {
			event.preventDefault();
			button.closest(".dash-table-row, .dash-track-row")?.click();
		});
	});
};
