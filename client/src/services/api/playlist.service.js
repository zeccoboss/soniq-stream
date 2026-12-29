import { BaseService } from "./base.service.js";
import { ENDPOINTS } from "./endpoints.js";

class PlaylistService extends BaseService {
	getMine({ signal } = {}) {
		return this.get(ENDPOINTS.PLAYLIST.BASE, { signal });
	}

	getPlaylist(identifier, { signal } = {}) {
		return this.get(ENDPOINTS.PLAYLIST.BY_ID(encodeURIComponent(identifier)), {
			signal,
		});
	}

	create({ name, visibility, description } = {}) {
		return this.post(ENDPOINTS.PLAYLIST.BASE, {
			name,
			visibility,
			description,
		});
	}

	deletePlaylist(uuid) {
		return this.delete(ENDPOINTS.PLAYLIST.BY_ID(encodeURIComponent(uuid)));
	}

	update(uuid, { name, description, visibility } = {}) {
		return this.patch(ENDPOINTS.PLAYLIST.BY_ID(encodeURIComponent(uuid)), {
			name,
			description,
			visibility,
		});
	}

	toggleSave(uuid) {
		return this.patch(
			`${ENDPOINTS.PLAYLIST.BY_ID(encodeURIComponent(uuid))}/save`,
		);
	}

	getPicker(trackUuid, signal) {
		return this.get(ENDPOINTS.PLAYLIST.PICKER, {
			params: { track: trackUuid },
			signal,
		});
	}

	toggleTrack({ playlistUuid, trackUuid, action }) {
		return this.post(ENDPOINTS.PLAYLIST.TOGGLE_ITEM, {
			playlistUuid,
			trackUuid,
			action, // "add" | "remove"
		});
	}
}

export const playlistService = new PlaylistService();
