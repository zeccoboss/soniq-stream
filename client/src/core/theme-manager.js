// @zecco/core/theme-manager.js
import { appConfig } from "@zecco/config/app.config.js";
import {
	readFromLocalStorage,
	writeToLocalStorage,
} from "@zecco/services/storage/local-storage";

class ThemeManager {
	constructor() {
		this.currentTheme = this.normalizeTheme(readFromLocalStorage("theme"));
		this.systemMediaQuery = null;
		this.systemThemeListener = (event) => {
			if (this.currentTheme !== "System") return;

			this.applyThemeProperties(event.matches ? "Dark" : "Light");
			this.currentTheme = "System";
		};
	}

	/** Normalize saved values while keeping unknown values on the safe default. */
	normalizeTheme(theme) {
		const normalized = typeof theme === "string"
			? theme.toLowerCase()
			: "";

		if (normalized === "light") return "Light";
		if (normalized === "system") return "System";
		return "Dark";
	}

	/**
	 * Initializes the theme on application boot
	 */
	init() {
		if (this.currentTheme === "System") {
			this.applySystemTheme();
			this.watchSystemTheme();
		} else {
			this.applyThemeProperties(this.currentTheme);
		}
	}

	/**
	 * Iterates over the config values and injects them into the document root
	 * @param {'Dark' | 'Light'} themeName
	 */
	applyThemeProperties(themeName) {
		const themeData = appConfig.THEMES[themeName];
		if (!themeData) return;

		const root = document.documentElement;
		root.style.colorScheme = themeName.toLowerCase();

		// Update HTML data attribute for scoped styling if needed
		root.setAttribute("data-theme", themeName.toLowerCase());

		// Dynamically assign each custom property from appConfig
		Object.entries(themeData).forEach(([property, value]) => {
			root.style.setProperty(property, value);
		});

		this.currentTheme = themeName;
	}

	setDark() {
		this.stopWatchingSystemTheme();
		writeToLocalStorage("theme", "Dark");
		this.applyThemeProperties("Dark");
	}

	setLight() {
		this.stopWatchingSystemTheme();
		writeToLocalStorage("theme", "Light");
		this.applyThemeProperties("Light");
	}

	setSystem() {
		writeToLocalStorage("theme", "System");
		this.applySystemTheme();
		this.watchSystemTheme();
	}

	applySystemTheme() {
		this.systemMediaQuery ??= window.matchMedia("(prefers-color-scheme: dark)");
		const prefersDark = this.systemMediaQuery.matches;
		const targetTheme = prefersDark ? "Dark" : "Light";
		this.applyThemeProperties(targetTheme);
		this.currentTheme = "System";
	}

	watchSystemTheme() {
		this.systemMediaQuery ??= window.matchMedia("(prefers-color-scheme: dark)");
		this.systemMediaQuery.removeEventListener?.("change", this.systemThemeListener);
		this.systemMediaQuery.addEventListener?.("change", this.systemThemeListener);
		// Support older browsers that expose MediaQueryList.onchange only.
		if (!this.systemMediaQuery.addEventListener) {
			this.systemMediaQuery.onchange = this.systemThemeListener;
		}
	}

	stopWatchingSystemTheme() {
		if (!this.systemMediaQuery) return;

		this.systemMediaQuery.removeEventListener?.("change", this.systemThemeListener);
		if (!this.systemMediaQuery.removeEventListener) {
			this.systemMediaQuery.onchange = null;
		}
	}
}

export const themeManager = new ThemeManager();
