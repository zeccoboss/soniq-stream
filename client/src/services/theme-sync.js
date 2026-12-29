import { themeManager } from "@zecco/core/theme-manager.js";
import { store } from "@zecco/store/index.js";
import meService from "@zecco/services/api/me.service.js";
import {
	readFromLocalStorage,
	writeToLocalStorage,
	removeFromLocalStorage,
} from "@zecco/services/storage/local-storage.js";

const PENDING_THEME_KEY = "pending_theme";
let flushing = false;

const getPendingTheme = () => {
	const pending = readFromLocalStorage(PENDING_THEME_KEY);
	const userUuid = store.auth.user?.uuid;
	return userUuid && pending?.userUuid === userUuid ? pending.theme : null;
};

const flushPendingTheme = async () => {
	const pending = readFromLocalStorage(PENDING_THEME_KEY);
	const user = store.auth.user;
	if (
		flushing ||
		!navigator.onLine ||
		!store.auth.isAuthenticated ||
		!user?.uuid ||
		pending?.userUuid !== user.uuid
	) return;

	flushing = true;
	try {
		const response = await meService.updateSettings({ theme: pending.theme });
		if (response?.success === false) {
			throw new Error(response.message || "Theme update failed");
		}
		const current = readFromLocalStorage(PENDING_THEME_KEY);
		if (current?.userUuid === pending.userUuid && current?.theme === pending.theme) {
			removeFromLocalStorage(PENDING_THEME_KEY);
		}
	} catch (error) {
		console.warn("[ThemeSync] Could not sync theme:", error?.message);
	} finally {
		flushing = false;
	}
};

const saveTheme = (theme) => {
	const normalizedTheme = String(theme).toLowerCase();
	const themeMethod = `set${normalizedTheme[0]?.toUpperCase()}${normalizedTheme.slice(1)}`;
	themeManager[themeMethod]?.();
	store.auth.updateSettings({ theme: normalizedTheme });

	const user = store.auth.user;
	if (store.auth.isAuthenticated && user?.uuid) {
		writeToLocalStorage(PENDING_THEME_KEY, {
			theme: normalizedTheme,
			userUuid: user.uuid,
		});
		flushPendingTheme();
	}
};

window.addEventListener("online", flushPendingTheme);

export { saveTheme, flushPendingTheme, getPendingTheme };
