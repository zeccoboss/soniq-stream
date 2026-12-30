export class MediaSessionController {
	constructor(deps) {
		this.deps = deps;
	}

	setupControls() {
		if (!("mediaSession" in navigator)) return;

		const handlers = {
			play: () => {
				this.deps.wake();
				this.deps.play();
			},
			pause: () => this.deps.pause(),
			previoustrack: () => {
				this.deps.wake();
				this.deps.prev();
			},
			nexttrack: () => {
				this.deps.wake();
				this.deps.next();
			},
			seekto: (details) => {
				if (details.seekTime != null) this.deps.seekTo(details.seekTime);
			},
			// On iOS, registering seek handlers REPLACES the prev/next buttons with
			// +/-10s buttons, so make sure they stay unset.
			seekbackward: null,
			seekforward: null,
		};

		for (const [action, handler] of Object.entries(handlers)) {
			try {
				navigator.mediaSession.setActionHandler(action, handler);
			} catch {
				/* action not supported on this browser */
			}
		}

		this.updatePlaybackState();
	}

	updatePlaybackState() {
		if (!("mediaSession" in navigator)) return;
		navigator.mediaSession.playbackState = !this.deps.getTrack()
			? "none"
			: this.deps.isPlaying()
				? "playing"
				: "paused";
	}

	updatePositionState() {
		if (!("mediaSession" in navigator)) return;
		if (!navigator.mediaSession.setPositionState) return;

		const duration = this.deps.getDuration();
		// setPositionState throws on NaN / 0 / Infinity durations
		if (!Number.isFinite(duration) || duration <= 0) return;

		try {
			navigator.mediaSession.setPositionState({
				duration,
				playbackRate: this.deps.getPlaybackRate() || 1,
				position: Math.min(Math.max(0, this.deps.getProgress()), duration),
			});
		} catch {
			/* ignore bad state */
		}
	}

	setMetadata(track) {
		if (!("mediaSession" in navigator)) return;

		if (!track) {
			navigator.mediaSession.metadata = null;
			return;
		}

		const cover = track.coverUrl ?? track.cover;

		navigator.mediaSession.metadata = new MediaMetadata({
			title: track.title || "Unknown Title",
			artist: track.artist || "Unknown Artist",
			artwork: cover
				? [
						{ src: cover, sizes: "96x96" },
						{ src: cover, sizes: "256x256" },
						{ src: cover, sizes: "512x512" },
					]
				: [],
		});
	}
}
