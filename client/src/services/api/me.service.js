import { BaseService } from "./base.service";
import { ENDPOINTS } from "./endpoints";

class MeService extends BaseService {
	getProfile(signal = null) {
		return this.get(ENDPOINTS.ME.BASE, { signal });
	}

	// ── Settings ─────────────────────────────────────────────
	getSettings(signal = null) {
		return this.get(ENDPOINTS.ME.SETTINGS, { signal });
	}

	/** @param {object} patch nested patch, e.g. { privacy: { showLikes: true } } */
	updateSettings(patch, signal = null) {
		return this.patch(ENDPOINTS.ME.SETTINGS, patch, { signal });
	}

	// ── Account ──────────────────────────────────────────────
	/** @param {{username?:string, firstName?:string, lastName?:string, bio?:string}} fields */
	updateProfile(fields, signal = null) {
		return this.put(ENDPOINTS.USER.UPDATE_ME, fields, { signal });
	}

	changePassword(currentPassword, newPassword, signal = null) {
		return this.post(
			ENDPOINTS.AUTH.CHANGE_PASSWORD,
			{ currentPassword, newPassword },
			{ signal },
		);
	}

	/** Server route is DELETE /users/:uuid (owner or admin). */
	deleteAccount(userUuid, signal = null) {
		return this.delete(ENDPOINTS.USER.PROFILE(userUuid), { signal });
	}

	// ── Library / player ─────────────────────────────────────
	getLibrary(options = {}, signal = null) {
		return this.get(ENDPOINTS.ME.LIBRARY, { params: options, signal });
	}

	getPlayerState(signal = null) {
		return this.get(ENDPOINTS.ME.PLAYER, { signal });
	}

	updatePlayerState(state, signal = null) {
		return this.patch(ENDPOINTS.ME.PLAYER, state, { signal });
	}

	async uploadTrack(formData, onProgress, signal = null) {
		return this.post(ENDPOINTS.UPLOAD.TRACK, formData, {
			signal,
			headers: { "Content-Type": "multipart/form-data" },
			timeout: 0, // overrides the 15s global timeout
			onUploadProgress: (progressEvent) => {
				if (progressEvent.total) {
					onProgress(
						Math.round(
							(progressEvent.loaded * 100) / progressEvent.total,
						),
					);
				}
			},
		});
	}

	/** @param {"avatar"|"banner"} type @param {File} file */
	updateImage(type, file, signal = null) {
		const formData = new FormData();
		formData.append("type", type);
		formData.append("image", file);
		// Axios would JSON-encode FormData under the instance's default header
		return this.patch(ENDPOINTS.IMAGES.BASE, formData, {
			signal,
			headers: { "Content-Type": "multipart/form-data" },
			timeout: 0,
		});
	}

	removeImage(type, signal = null) {
		return this.delete(ENDPOINTS.IMAGES.BY_TYPE(type), { signal });
	}

	getSearches() {
		return this.get(ENDPOINTS.ME.SEARCHES);
	}

	saveSearch(searchTerm) {
		return this.post(
			`${ENDPOINTS.ME.SEARCHES.replace("searches", "recent-searches")}`,
			{ searchTerm },
		);
	}
	clearSearches() {
		return this.delete(ENDPOINTS.ME.SEARCHES);
	}
}

const meService = new MeService();
export default meService;
