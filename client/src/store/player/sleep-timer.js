export class SleepTimer {
	#timeoutId = null;
	#endsAt = 0;
	#onFire;
	#emit;

	constructor({ onFire, emit }) {
		this.#onFire = onFire;
		this.#emit = emit;
	}

	start(ms) {
		if (!Number.isFinite(ms) || ms <= 0) return;
		if (this.#timeoutId) clearTimeout(this.#timeoutId);

		this.#endsAt = Date.now() + ms;
		this.#timeoutId = setTimeout(() => this.fire(), ms);
		this.#emit("player_store:sleep_started", ms);
	}

	fire() {
		if (this.#timeoutId) clearTimeout(this.#timeoutId);
		this.#timeoutId = null;
		this.#endsAt = 0;
		this.#onFire();
		this.#emit("player_store:sleep_ended");
	}

	clear() {
		if (this.#timeoutId) clearTimeout(this.#timeoutId);
		this.#timeoutId = null;
		this.#endsAt = 0;
		this.#emit("player_store:sleep_cleared");
	}

	checkExpired() {
		if (this.#endsAt && Date.now() >= this.#endsAt) this.fire();
	}

	get remaining() {
		return this.#endsAt
			? Math.max(0, this.#endsAt - Date.now())
			: 0;
	}
}
