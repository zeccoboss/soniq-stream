export class AudioGraph {
	#audio;
	#ctx = null;
	#source = null;
	#gain = null;
	#analyser = null;
	#failed = false;

	constructor(audioElement) {
		this.#audio = audioElement;
	}

	ensure(volume) {
		if (!this.#ctx && !this.#failed) {
			let ctx = null;
			try {
				const AudioContextClass =
					window.AudioContext || window.webkitAudioContext;
				ctx = new AudioContextClass();

				const source = ctx.createMediaElementSource(this.#audio);
				const gain = ctx.createGain();
				const analyser = ctx.createAnalyser();

				source.connect(analyser);
				analyser.connect(gain);
				gain.connect(ctx.destination);

				this.#ctx = ctx;
				this.#source = source;
				this.#gain = gain;
				this.#analyser = analyser;

				// Once the graph owns the sound, volume lives on the gain
				// node only. If both the element and the gain are turned
				// down, volume gets applied twice (0.5 becomes 0.25), and
				// iOS ignores audio.volume anyway.
				this.#gain.gain.value = volume;
				this.#audio.volume = 1;
			} catch (err) {
				// The element then plays natively, just without analyser/gain.
				console.warn("[PlayerStore] Web Audio setup failed:", err);
				this.#failed = true;
				ctx?.close?.().catch(() => {});
			}
		}

		// Browsers suspend the context (hidden tab, iOS interruptions).
		// Never await this: on iOS the promise can stay pending until a
		// gesture, and awaiting it would freeze play().
		if (this.#ctx && this.#ctx.state !== "running") {
			this.#ctx.resume().catch(() => {});
		}
	}

	applyVolume(volume) {
		if (this.#gain && this.#ctx) {
			this.#audio.volume = 1;
			// short ramp instead of a hard jump, avoids clicks
			this.#gain.gain.setTargetAtTime(volume, this.#ctx.currentTime, 0.015);
		} else {
			this.#audio.volume = volume;
		}
	}

	get analyser() {
		return this.#analyser;
	}
}
