import { mobileScreen } from "@zecco/core/screen-break-points.js";
import {
	pushOverlay,
	closeOverlay,
	forgetOverlay,
} from "@zecco/core/overlay-history.js";
import { DesktopFullPlayer } from "./DesktopFullPlayer.js";
import { MobileFullPlayer } from "./MobileFullPlayer.js";
import { playerEvents } from "@zecco/pages/Player/player.events.js";
import { store } from "@zecco/store/index.js";

let activeOverlay = null;

export const openPlayerOverlay = ({ view = "player" } = {}) => {
	// the layout can be rebuilt (breakpoint change) and wipe the overlay
	// without telling us, which used to block the player from ever reopening
	if (activeOverlay && !activeOverlay.isConnected) activeOverlay = null;
	if (!store.player.currentTrack || activeOverlay) return;
	const app = document.getElementById("app");
	if (!app) return;

	const isMobile = mobileScreen.matches;
	const overlay = document.createElement("section");
	overlay.className = "player-page player-overlay";
	overlay.id = "player-overlay";
	overlay.append((isMobile ? MobileFullPlayer : DesktopFullPlayer)());
	activeOverlay = overlay;
	app.classList.add(isMobile ? "player-open-mobile" : "player-open-desktop");
	app.append(overlay);

	let cleanupEvents = null;
	let closed = false;

	// removes the overlay, never touches history
	const teardown = () => {
		if (closed) return;
		closed = true;
		cleanupEvents?.();
		cleanupEvents = null;
		window.removeEventListener("router:navigate", onRouteChange);
		mobileScreen.removeEventListener("change", onBreakpoint);
		app.classList.remove("player-open-mobile", "player-open-desktop");
		overlay.remove();
		if (activeOverlay === overlay) activeOverlay = null;
	};
	// closed by the user: remove the sentinel history entry as well
	const collapse = () => {
		closeOverlay(teardown);
		teardown();
	};
	// a link or navigate() happened: history already moved on
	const onRouteChange = () => {
		forgetOverlay(teardown);
		teardown();
	};
	const onBreakpoint = () => collapse(); // overlay UI is built for one size only

	window.addEventListener("router:navigate", onRouteChange);
	mobileScreen.addEventListener("change", onBreakpoint);
	pushOverlay(teardown);
	cleanupEvents = playerEvents(overlay, { isMobile, collapse, view });
	overlay.__onUnmount = collapse;
};

export const closePlayerOverlay = () => activeOverlay?.__onUnmount?.();
