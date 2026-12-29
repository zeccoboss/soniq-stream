import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { themeManager } from "@zecco/core/theme-manager.js";
import { SettingsDesktop } from "./SettingsDesktop.js";
import { SettingsMobile } from "./SettingsMobile.js";
import { settingsEvents } from "@zecco/pages/Settings/settings.events.js";
import { store } from "@zecco/store/index.js";
import meService from "@zecco/services/api/me.service.js";
import {
	filterSettingsPanels,
	showMobPanel,
	releaseMobPanel,
} from "./settings.helpers.js";
import { deepMerge } from "@zecco/utils/object-path.js";
import { getPendingSettings } from "@zecco/services/settings-sync.js";

/**
 * SettingsPage — Main settings orchestrator
 *
 * State machine:
 *   skeleton → (user loaded) → auth | content
 *   content  → (save)        → loading → content | error
 *   error    → (retry)       → loading → content | error
 *
 * @async
 * @param {Object} ctx - Router context
 * @returns {Promise<Element>} Root element with __onUnmount lifecycle
 */
export const SettingsPage = async (ctx) => {
	const root = document.createElement("section");
	root.className = "settings-page";

	let state = "skeleton";
	let isMounted = true;
	let controller = null;
	let userData = null;
	let settingsData = null;
	let requestedPanelHandled = false;

	const isMobile = mobileScreen.matches;
	const UI = isMobile ? SettingsMobile : SettingsDesktop;

	// ── Render ───────────────────────────────────────────────
	const render = async () => {
		if (!isMounted) return;
		root.__settingsData = settingsData;
		root.__settingsUserData = userData;
		const view = await UI({ state, ctx, userData, settingsData });
		releaseMobPanel();
		root.replaceChildren(view);
		try {
			const lastLogout = localStorage.getItem("lastLogout");
			if (lastLogout) {
				const { at, reason } = JSON.parse(lastLogout);
				const signOutNote = document.createElement("p");
				signOutNote.textContent = `Last sign-out: ${new Date(at).toLocaleString()} (${reason})`;
				signOutNote.style.cssText =
					"margin: 8px 16px; color: var(--text-secondary, #888); font-size: 0.75rem;";
				root.append(signOutNote);
			}
		} catch (e) {
			console.warn("[SettingsPage] Could not read last sign-out:", e?.message);
		}
		// Bind events to fresh DOM every render
		settingsEvents(root, { state, setState, userData, settingsData });
	};

	// ── State updater ────────────────────────────────────────
	// Exposed to events file so it can trigger state transitions
	// e.g. setState("loading") before an API call,
	//      setState("content") on success,
	//      setState("error")   on failure
	const setState = async (newState) => {
		state = newState;
		await render();
	};

	// ── Data loader ──────────────────────────────────────────
	const loadData = async () => {
		try {
			if (!isMounted) return;

			// Show skeleton immediately
			state = "skeleton";
			await render();

			// Check auth
			const user = store?.auth.user;
			if (!user || !store?.auth.isAuthenticated) {
				state = "auth";
				await render();
				return;
			}

			userData = user;

			// Fetch user settings from API
			try {
				controller = new AbortController();
				const response = await meService.getSettings(controller.signal);
				settingsData = deepMerge(response?.data ?? {}, getPendingSettings() ?? {});

				// Update store preferences with fetched settings
				if (settingsData && typeof settingsData === "object") {
					store.setPreferences(settingsData);
					const themeName = `${settingsData.theme || "system"}`;
					const themeMethod = `set${themeName[0].toUpperCase()}${themeName.slice(1).toLowerCase()}`;
					themeManager[themeMethod]?.();
				}
			} catch (settingsErr) {
				console.warn(
					"[SettingsPage] Settings fetch error, using defaults:",
					settingsErr,
				);
				// Use default preferences from store if fetch fails
				settingsData = deepMerge(
					store.auth.settings ?? store.auth.user?.settings ?? {},
					getPendingSettings() ?? {},
				);
			}

			if (!isMounted) return;

			state = "content";
			await render();
			if (!requestedPanelHandled) {
				requestedPanelHandled = true;
				if (new URLSearchParams(window.location.search).get("panel") === "profile") {
					if (isMobile) showMobPanel("profile", settingsData, userData);
					else filterSettingsPanels("profile");
				}
			}
		} catch (err) {
			if (err?.name !== "AbortError" && isMounted) {
				console.error("[SettingsPage] Load error:", err);
				state = "error";
				await render();
			}
		}
	};

	// ── Initialize theme ────────────────────────────────────
	try {
		themeManager.init();
	} catch (err) {
		console.error("[SettingsPage] Theme initialization error:", err);
	}

	// ── Boot ─────────────────────────────────────────────────
	try {
		await loadData();
	} catch (err) {
		console.error("[SettingsPage] Boot error:", err);
	}

	// ── Lifecycle ────────────────────────────────────────────
	root.__onUnmount = () => {
		releaseMobPanel();
		isMounted = false;
		controller?.abort();
	};

	return root;
};
