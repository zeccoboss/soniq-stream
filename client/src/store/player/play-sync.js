export const SYNC_DEBOUNCE_MS = 500;
export const SYNC_HEARTBEAT_MS = 30_000;

export class PlaySync {
	#timerId = null;
	#heartbeatId = null;
	#state = null;
	#deps;

	constructor(deps) {
		this.#deps = deps;
	}

	schedule() {
		// Local copy is instant. The DB call is a trailing debounce: bursts
		// (rapid skipping, seek + pause) collapse into ONE request that sends
		// the final state. The old version dropped everything within 500ms,
		// so the last state change could be lost.
		this.#state = this.#deps.getSnapshot();
		this.#deps.storageSet("play_state", this.#state);

		if (!this.#deps.isAuthenticated()) return;

		if (this.#timerId) clearTimeout(this.#timerId);
		this.#timerId = setTimeout(() => this.flush(), SYNC_DEBOUNCE_MS);
	}

	async flush() {
		if (this.#timerId) {
			clearTimeout(this.#timerId);
			this.#timerId = null;
		}
		if (!this.#deps.isAuthenticated()) return;

		try {
			await this.#deps.syncToServer(this.#deps.getSnapshot());
		} catch (err) {
			console.warn("[PlayerStore] Sync failed:", err?.message);
		}
	}

	startHeartbeat() {
		if (this.#heartbeatId) return;
		this.#heartbeatId = setInterval(
			() => this.schedule(),
			SYNC_HEARTBEAT_MS,
		);
	}

	stopHeartbeat() {
		if (!this.#heartbeatId) return;
		clearInterval(this.#heartbeatId);
		this.#heartbeatId = null;
	}

	handleUnload(isPlaying) {
		const state = { ...this.#deps.getSnapshot(), isPlaying: false };
		this.#deps.storageSet("play_state", state);

		if (
			this.#deps.isAuthenticated() &&
			state.trackUuid &&
			(isPlaying || this.#timerId)
		) {
			this.#deps.saveOnExit(state).catch(() => {});
		}
	}

	get state() {
		return this.#state ? { ...this.#state } : null;
	}
}
