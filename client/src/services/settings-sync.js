import { themeManager } from "@zecco/core/theme-manager.js";
import { store } from "@zecco/store/index.js";
import meService from "@zecco/services/api/me.service.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import { deepMerge } from "@zecco/utils/object-path.js";
import {
	readFromLocalStorage,
	writeToLocalStorage,
	removeFromLocalStorage,
} from "@zecco/services/storage/local-storage.js";

const PENDING_SETTINGS_KEY = "pending_settings";
const PENDING_THEME_KEY = "pending_theme";
let flushing = false;

const migratePendingTheme = () => {
	const legacy = readFromLocalStorage(PENDING_THEME_KEY);
	if (!legacy?.userUuid || legacy.theme == null) return;

	const pending = readFromLocalStorage(PENDING_SETTINGS_KEY);
	if (pending && pending.userUuid !== legacy.userUuid) return;

	writeToLocalStorage(PENDING_SETTINGS_KEY, {
		userUuid: legacy.userUuid,
		patch: deepMerge(pending?.patch ?? {}, { theme: legacy.theme }),
	});
	removeFromLocalStorage(PENDING_THEME_KEY);
};

migratePendingTheme();

const getPendingSettings = () => {
	migratePendingTheme();
	const userUuid = store.auth.user?.uuid;
	const pending = readFromLocalStorage(PENDING_SETTINGS_KEY);
	return userUuid && pending?.userUuid === userUuid ? pending.patch : null;
};

const flushPendingSettings = async () => {
	if (flushing || !navigator.onLine || !store.auth.isAuthenticated) return;

	const userUuid = store.auth.user?.uuid;
	if (!userUuid) return;

	flushing = true;
	try {
		while (
			navigator.onLine &&
			store.auth.isAuthenticated &&
			store.auth.user?.uuid === userUuid
		) {
			const pending = readFromLocalStorage(PENDING_SETTINGS_KEY);
			if (pending?.userUuid !== userUuid || !pending.patch) return;

			try {
				const response = await meService.updateSettings(pending.patch);
				if (response?.success === false) {
					throw new Error(response.message || "Settings update failed");
				}

				const current = readFromLocalStorage(PENDING_SETTINGS_KEY);
				if (
					current?.userUuid === pending.userUuid &&
					JSON.stringify(current.patch) === JSON.stringify(pending.patch)
				) {
					removeFromLocalStorage(PENDING_SETTINGS_KEY);
					return;
				}
			} catch (error) {
				const status = error?.status;
				const isPermanentClientError =
					status >= 400 &&
					status < 500 &&
					![401, 408, 429].includes(status);
				if (!isPermanentClientError) {
					console.warn("[SettingsSync] Could not sync settings:", error?.message);
					return;
				}

				const current = readFromLocalStorage(PENDING_SETTINGS_KEY);
				if (
					current?.userUuid === pending.userUuid &&
					JSON.stringify(current.patch) === JSON.stringify(pending.patch)
				) {
					removeFromLocalStorage(PENDING_SETTINGS_KEY);
					toast({
						message: "Some settings could not be saved.",
						type: "error",
					});
					return;
				}
			}
		}
	} finally {
		flushing = false;
	}
};

const saveSetting = async (patch) => {
	store.auth.updateSettings(patch);

	const userUuid = store.auth.user?.uuid;
	if (!store.auth.isAuthenticated || !userUuid) return;

	const pending = readFromLocalStorage(PENDING_SETTINGS_KEY);
	writeToLocalStorage(PENDING_SETTINGS_KEY, {
		userUuid,
		patch: deepMerge(
			pending?.userUuid === userUuid ? pending.patch ?? {} : {},
			patch,
		),
	});
	await flushPendingSettings();
};

const saveTheme = (theme) => {
	const normalizedTheme = String(theme).toLowerCase();
	const themeMethod = `set${normalizedTheme[0]?.toUpperCase()}${normalizedTheme.slice(1)}`;
	themeManager[themeMethod]?.();
	return saveSetting({ theme: normalizedTheme });
};

window.addEventListener("online", flushPendingSettings);

export { saveSetting, saveTheme, flushPendingSettings, getPendingSettings };
