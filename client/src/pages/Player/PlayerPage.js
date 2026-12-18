import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { DesktopFullPlayer } from "./DesktopFullPlayer.js";
import { MobileFullPlayer } from "./MobileFullPlayer.js";
import { playerEvents } from "@zecco/pages/Player/player.events.js";
import { store } from "@zecco/store/index.js";

let activeOverlay = null;

/** Mount the full player above the current page without touching router history. */
export const openPlayerOverlay = () => {
	if (!store.player.currentTrack || activeOverlay) return;
	const app = document.getElementById("app");
	if (!app) return;

	const isMobile = mobileScreen.matches;
	const overlay = document.createElement("section");
	overlay.className = "player-page player-overlay";
	overlay.id = "player-overlay";
	const UI = isMobile ? MobileFullPlayer : DesktopFullPlayer;
	overlay.append(UI());
	activeOverlay = overlay;
	app.classList.add(isMobile ? "player-open-mobile" : "player-open-desktop");
	app.append(overlay);

	const close = () => {
		if (activeOverlay !== overlay) return;
		cleanupEvents?.();
		cleanupEvents = null;
		app.classList.remove("player-open-mobile", "player-open-desktop");
		overlay.remove();
		activeOverlay = null;
	};
	const onRouteChange = () => close();
	window.addEventListener("router:navigate", onRouteChange, { once: true });
	let cleanupEvents = playerEvents(overlay, { isMobile, collapse: close });
	overlay.__onUnmount = () => {
		window.removeEventListener("router:navigate", onRouteChange);
		close();
	};
};

export const closePlayerOverlay = () => activeOverlay?.__onUnmount?.();
