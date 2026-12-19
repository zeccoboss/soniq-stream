// top of file
import { DEFAULT_SETTINGS } from "@zecco/config/settings.config.js";
import { buildPatch, deepMerge } from "@zecco/utils/object-path.js";
import { BaseStore } from "./base.store";

class AuthStore extends BaseStore {
	#user = null;
	#token = null;

	get user() {
		return this.#user;
	}
	set user(data) {
		if (!data || typeof data !== "object") {
			console.error("[AuthStore]: Invalid user data.");
			return;
		}

		this.#user = {
			uuid: data.uuid ?? null,
			username: data.username ?? null,
			email: data.email ?? null,
			avatar: data.avatar ?? null,
			isVerified: data.isVerified ?? false,
			isAdmin: data.isAdmin ?? false,
			...data,
			// Nest your settings object safely right inside the user model
			settings: deepMerge(DEFAULT_SETTINGS, data.settings ?? {}),
		};

		this.storageSet("user", this.#user);
		this.emit("auth_store:auth_changed", this.#user);
		// Optional: Emit a dedicated settings event so UI elements like Theme togglers don't have to listen to a massive profile block change
		this.emit("auth_store:settings_changed", this.#user.settings);
	}

	get settings() {
		return this.#user?.settings ?? null;
	}

	/**
	 * Updates specific root user details or nested settings profiles in memory
	 */
	updateUser(fields, value = null) {
		if (!this.#user) return console.error("[AuthStore]: No user to update.");

		const updates = typeof fields === "string" ? { [fields]: value } : fields;
		if (!updates || typeof updates !== "object") return;

		this.#user = { ...this.#user, ...updates };
		this.storageSet("user", this.#user);
		this.emit("auth_store:auth_changed", this.#user);
	}

	/**
	 * updateSettings("privacy.showLikes", true)   // dotted path
	 * updateSettings({ privacy: { showLikes: true } }) // nested patch
	 */
	updateSettings(pathOrPatch, value = null) {
		if (!this.#user) return;

		const patch =
			typeof pathOrPatch === "string"
				? buildPatch(pathOrPatch, value)
				: pathOrPatch;
		if (!patch || typeof patch !== "object") return;

		this.#user.settings = deepMerge(this.#user.settings, patch);
		this.storageSet("user", this.#user);

		this.emit("auth_store:auth_changed", this.#user);
		this.emit("auth_store:settings_changed", this.#user.settings);
	}

	get token() {
		return this.#token;
	}
	set token(value) {
		if (!value || typeof value !== "string") {
			this.storageRemove("token");
			return;
		}
		this.#token = value;
		this.storageSet("token", value);
	}

	get isLoggedIn() {
		return !!this.#token;
	}
	get isAuthenticated() {
		return !!this.#token || !!this.storageGet("token");
	}

	setAuth(user, token) {
		this.token = token;
		this.user = user; // Set user last so it captures token availability if needed
	}

	clear() {
		this.#user = null;
		this.#token = null;
		this.storageRemove("token");
		this.storageRemove("user");
		this.emit("auth_store:auth_changed", null);
		this.emit("auth_store:settings_changed", null);
	}

	init() {
		const token = this.storageGet("token");
		const user = this.storageGet("user");
		if (token) this.#token = token;
		if (user) this.#user = user;
	}
}

export { AuthStore };
