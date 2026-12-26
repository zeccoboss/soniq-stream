import { BaseStore } from "./base.store";
import { AuthStore } from "./auth.store";
import { PlayerStore } from "./player.store";
import { UiStore } from "./ui.store";
import { trackService } from "@zecco/services/api/track.service";
import { toCoverUrl } from "@zecco/pages/Library/library.helpers.js";
import { toast } from "@zecco/components/Toast/Toast.js";

class AppStore extends BaseStore {
	constructor() {
		super();

		this.auth = new AuthStore();
		this.player = new PlayerStore();
		this.auth.on("auth_store:auth_changed", (user) => {
			if (user && !this.ui.deepLinkTrackId) this.player.restoreSavedState();
		});
		this.ui = new UiStore();

		// if you actually have it, otherwise remove this line entirely
		this.preferences = new BaseStore();
	}

	setPreferences(preferences, value = null) {
		if (!preferences) return;

		if (typeof preferences === "string") {
			this.auth?.updateSettings?.(preferences, value);
			return;
		}

		if (preferences && typeof preferences === "object") {
			this.auth?.updateSettings?.(preferences);
		}
	}

	// -----------------------------
	// Player orchestration
	// -----------------------------

	async playTrack(track) {
		// no token passing needed
		await this.player.prepare(track);
		this.player.play();
	}

	// -----------------------------
	// Deep link handling
	// -----------------------------

	async initDeepLink() {
		const trackId = this.ui.captureDeepLink?.();

		if (!trackId) return;

		console.log(`[AppStore]: Deep link detected → ${trackId}`);

		try {
			const response = await trackService.getTrackByUuid(trackId);
			const result = response?.data?.data ?? response?.data;
			if (!result?.uuid) throw new Error("Track unavailable");

			const coverUrl = toCoverUrl(result.cover);
			const track = {
				...result,
				cover: coverUrl || null,
				coverUrl: coverUrl || null,
			};
			await this.player.loadQueue([track], 0, "Shared link");

			let blocked = false;
			const onBlocked = (error) => {
				if (error?.name === "NotAllowedError") blocked = true;
			};
			const unsubscribe = this.player.on(
				"player_store:play_blocked",
				onBlocked,
			);
			try {
				await this.player.play();
			} catch (error) {
				if (error?.name === "NotAllowedError") blocked = true;
			} finally {
				unsubscribe?.();
			}
			if (blocked || !this.player.isPlaying) {
				this.player.pause();
				toast({ message: "Tap play to listen", type: "info" });
			}

			const url = new URL(window.location.href);
			url.searchParams.delete("track");
			history.replaceState(
				history.state,
				"",
				`${url.pathname}${url.search}${url.hash}`,
			);
			this.ui.clearDeepLink();
			const { openPlayerOverlay } = await import(
				"@zecco/pages/Player/PlayerPage.js"
			);
			openPlayerOverlay();
		} catch (err) {
			console.error("Deep link failed:", err);
			const url = new URL(window.location.href);
			url.searchParams.delete("track");
			history.replaceState(
				history.state,
				"",
				`${url.pathname}${url.search}${url.hash}`,
			);
			this.ui.clearDeepLink();
			toast({ message: "This track isn't available", type: "error" });
		}
	}

	// -----------------------------
	// Lifecycle
	// -----------------------------

	clearAll() {
		this.auth.clear();
		this.player.clear();
		this.ui.clear();

		// safe guard
		this.preferences?.clear?.();
	}

	init() {
		this.ui.init();
		this.auth.init();
		if (!this.ui.captureDeepLink?.()) this.player.restoreSavedState();
	}
}

const store = new AppStore();
export { store };
