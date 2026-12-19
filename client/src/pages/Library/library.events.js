/** biome-ignore-all lint/correctness/noUnusedImports: <> */
/** biome-ignore-all assist/source/organizeImports: <import sorting issues> */
import { toast } from "@zecco/components/Toast/Toast";
import showPlaylistModal from "@zecco/components/PlaylistModal/PlaylistModal";
import { showOptionsMenu } from "@zecco/components/OptionsMenu/OptionsMenu";
import { hideModal, showModal } from "@zecco/components/Modal/Modal.js";
import { playlistService } from "@zecco/services/api/playlist.service";
import { trackService } from "@zecco/services/api/track.service";
import { store } from "@zecco/store/";
import { viewNavigate } from "@zecco/utils/view-navigate";
import { toPlayerTrack, escapeHtml } from "./library.helpers.js";

const SLEEP_MINUTES = [15, 30, 60];

const QUEUE_TOASTS = {
	started: ["Playing now", "success"],
	added: ["Added to queue", "success"],
	next: ["Playing next", "success"],
	exists: ["Already in your queue", "info"],
	current: ["That's playing right now", "info"],
	moved: ["Moved to play next", "success"],
};
const notifyQueue = (result) => {
	const [message, type] = QUEUE_TOASTS[result] ?? [];
	if (message) toast({ message, type });
};

const shareTrack = async (track) => {
	const url = `${location.origin}/?track=${track.uuid}`; // matches store.captureDeepLink()
	try {
		if (navigator.share) {
			await navigator.share({
				title: track.title,
				text: `${track.title} — ${track.artist}`,
				url,
			});
		} else {
			await navigator.clipboard.writeText(url);
			toast({ message: "Link copied", type: "success" });
		}
		trackService.shareTrack(track.uuid, {}).catch(() => {}); // count only real shares
	} catch (err) {
		if (err?.name !== "AbortError")
			toast({ message: "Couldn't share this track", type: "error" });
	}
};

const removeFromLiked = async (track, onTrackRemoved) => {
	try {
		const res = await trackService.likeTrack(track.uuid); // server toggles
		if (res?.liked === false) {
			onTrackRemoved?.(track.uuid);
			toast({ message: "Removed from Liked Songs", type: "success" });
		} else {
			toast({
				message: "That track is liked again, nothing removed",
				type: "info",
			});
		}
	} catch {
		toast({ message: "Couldn't update your likes", type: "error" });
	}
};

const safeFileName = (s = "") =>
	s.replace(/[\\/:*?"<>|]/g, "").trim() || "track";

const downloadTrack = async (track) => {
	try {
		const res = await trackService.getDownloadUrl(track.uuid);
		const url = res?.data?.downloadUrl;
		if (!url) throw new Error("No download url");

		const a = document.createElement("a");
		a.href = url;
		a.download = `${safeFileName(track.artist)} - ${safeFileName(track.title)}`;
		a.rel = "noopener";
		document.body.appendChild(a);
		a.click();
		a.remove();
		toast({ message: "Download started", type: "success" });
	} catch {
		toast({ message: "Couldn't download this track", type: "error" });
	}
};

const deleteOwnTrack = async (track, onTrackRemoved) => {
	showModal({
		title: "Delete track?",
		message: `"${track.title}" will be permanently deleted. This can't be undone.`,
		type: "danger",
		confirmLabel: "Delete track",
		onConfirm: async () => {
			try {
				await trackService.deleteTrack(track.uuid);
				onTrackRemoved?.(track.uuid);
				hideModal();
				toast({ message: "Track deleted", type: "success" });
			} catch {
				hideModal();
				toast({ message: "Couldn't delete this track", type: "error" });
			}
		},
	});
};

const togglePlaylistTrack = async (playlist, track) => {
	const action = playlist.hasTrack ? "remove" : "add";
	try {
		await playlistService.toggleTrack({
			playlistUuid: playlist.uuid,
			trackUuid: track.uuid,
			action,
		});
		toast({
			message:
				action === "add"
					? `Added to "${playlist.name}"`
					: `Removed from "${playlist.name}"`,
			type: "success",
		});
	} catch {
		toast({ message: "Couldn't update that playlist", type: "error" });
	}
};

const openPlaylistPicker = async (anchorEl, track) => {
	try {
		const res = await playlistService.getPicker(track.uuid);
		const lists = res?.data ?? [];

		const createAndAdd = () =>
			showPlaylistModal({
				onCreate: async ({ name, description, visibility }) => {
					const created = await playlistService.create({
						name,
						description,
						visibility,
					});
					const playlistUuid = created?.data?.uuid;
					if (playlistUuid) {
						await playlistService.toggleTrack({
							playlistUuid,
							trackUuid: track.uuid,
							action: "add",
						});
					}
					toast({ message: `Added to "${name}"`, type: "success" });
				},
			});

		if (!lists.length) return createAndAdd(); // no playlists yet → straight to creating one

		showOptionsMenu(anchorEl, {
			title: "Add to playlist",
			actions: [
				...lists.map((p) => ({
					label: escapeHtml(p.name), // menu labels are injected as HTML
					icon: p.hasTrack ? "bi-check-circle-fill" : "bi-plus-circle",
					onClick: () => togglePlaylistTrack(p, track),
				})),
				{
					label: "New playlist",
					icon: "bi-plus-lg",
					onClick: createAndAdd,
				},
			],
		});
	} catch {
		toast({ message: "Couldn't load your playlists", type: "error" });
	}
};

const buildTrackActions = (track, { section, onTrackRemoved, anchorEl }) => {
	const player = store.player;
	const playerTrack = toPlayerTrack(track);
	const artistUuid = track?.user?.uuid;

	const actions = [
		{
			label: "Play next",
			icon: "bi-skip-forward-fill",
			onClick: () => notifyQueue(player.playNext(playerTrack)),
		},
		{
			label: "Add to queue",
			icon: "bi-list-ol",
			onClick: () => notifyQueue(player.addToQueue(playerTrack)),
		},
		{
			label: "Add to playlist",
			icon: "bi-music-note-list",
			onClick: () => openPlaylistPicker(anchorEl, track),
		},
	];
	if (artistUuid) {
		actions.push({
			label: "Go to Artist",
			icon: "bi-person-circle",
			onClick: () => viewNavigate("/profile", { identifier: artistUuid }),
		});
	}
	actions.push({
		label: "Share",
		icon: "bi-share",
		onClick: () => shareTrack(track),
	});

	actions.push({
		label: "Download",
		icon: "bi-download",
		onClick: () => downloadTrack(track),
	});

	// Only here: we know every row is liked. Elsewhere the server would have to say.
	if (section === "liked") {
		actions.push({
			label: "Remove from Liked Songs",
			icon: "bi-x-circle",
			danger: true,
			onClick: () => removeFromLiked(track, onTrackRemoved),
		});
	}
	const isOwn =
		section === "upload" ||
		(artistUuid && artistUuid === store.auth.user?.uuid);
	if (isOwn) {
		actions.push({
			label: "Delete track",
			icon: "bi-trash",
			danger: true,
			onClick: () => deleteOwnTrack(track, onTrackRemoved),
		});
	}

	return actions;
};

const buildSleepActions = () => {
	const player = store.player;
	const actions = SLEEP_MINUTES.map((min) => ({
		label: `Sleep in ${min} min`,
		icon: "bi-moon-stars",
		onClick: () => {
			player.setSleep(min * 60 * 1000);
			toast({ message: `Music will stop in ${min} min`, type: "success" });
		},
	}));
	if (player.sleepTimeRemaining > 0) {
		actions.push({
			label: "Cancel sleep timer",
			icon: "bi-x-circle",
			danger: true,
			onClick: () => {
				player.clearSleep();
				toast({ message: "Sleep timer cancelled", type: "info" });
			},
		});
	}
	return actions;
};

const buildPlaylistActions = (playlist, onPlaylistRemoved) => [
	{
		label: "Play playlist",
		icon: "bi-play-fill",
		onClick: async () => {
			try {
				const response = await playlistService.getPlaylist(playlist.uuid);
				const data = response?.data ?? response;
				const tracks = data?.trackIds ?? [];
				if (!tracks.length) {
					toast({ message: "This playlist has no playable tracks", type: "info" });
					return;
				}
				store.player.ensureAudioContext();
				store.player.loadQueue(tracks.map(toPlayerTrack), 0);
			} catch {
				toast({ message: "Couldn't play this playlist", type: "error" });
			}
		},
	},
	{
		label: "Add playlist to queue",
		icon: "bi-list-ol",
		onClick: async () => {
			try {
				const response = await playlistService.getPlaylist(playlist.uuid);
				const data = response?.data ?? response;
				const tracks = data?.trackIds ?? [];
				if (!tracks.length) {
					toast({ message: "This playlist has no playable tracks", type: "info" });
					return;
				}
				for (const track of tracks) {
					store.player.addToQueue(toPlayerTrack(track));
				}
				toast({ message: `Added ${tracks.length} tracks to the queue`, type: "success" });
			} catch {
				toast({ message: "Couldn't add this playlist to the queue", type: "error" });
			}
		},
	},
	{
		label: "Open playlist",
		icon: "bi-box-arrow-up-right",
		onClick: () => viewNavigate("/playlist", { identifier: playlist.uuid }),
	},
	{
		label: "Delete playlist",
		icon: "bi-trash",
		danger: true,
		onClick: () => showModal({
			title: "Delete playlist?",
			message: `"${playlist.name}" will be permanently deleted. This can't be undone.`,
			type: "danger",
			confirmLabel: "Delete playlist",
			onConfirm: async () => {
				try {
					await playlistService.deletePlaylist(playlist.uuid);
					onPlaylistRemoved?.(playlist.uuid);
					hideModal();
					toast({ message: "Playlist deleted", type: "success" });
				} catch {
					hideModal();
					toast({ message: "Couldn't delete this playlist", type: "error" });
				}
			},
		}),
	},
];

/**
 * libraryEvents — tabs, hero cards and "See all" are plain <a> tags the router
 * already handles. This wires everything that isn't navigation.
 */
const libraryEvents = (
	container,
	{
		section = null,
		getItems = () => [],
		onPlaylistCreated,
		onPlaylistRemoved,
		onTrackRemoved,
	} = {},
) => {
	if (!container) return;

	container.addEventListener("click", (e) => {
		// ── Create playlist ──────────────────────────────
		if (e.target.closest("#lib-new-playlist-btn, #lib-create-playlist-btn")) {
			showPlaylistModal({
				onCreate: async ({ name, description, visibility }) => {
					const res = await playlistService.create({
						name,
						description,
						visibility,
					});
					toast({ message: `"${name}" created`, type: "success" });
					if (res?.data) onPlaylistCreated?.(res.data);
				},
			});
			return;
		}

		// ── Header "…" → sleep timer ─────────────────────
		const moreBtn = e.target.closest("#lib-more-btn");
		if (moreBtn) {
			showOptionsMenu(moreBtn, {
				title: "Sleep timer",
				actions: buildSleepActions(),
			});
			return;
		}

		// ── Playlist card menu ───────────────────────────
		const playlistOptions = e.target.closest("[data-playlist-options]");
		if (playlistOptions) {
			const playlistEl = playlistOptions.closest("[data-playlist-uuid]");
			if (!playlistEl) return;
			const playlist = {
				uuid: playlistEl.dataset.playlistUuid,
				name: playlistEl.dataset.playlistName || "Playlist",
			};
			showOptionsMenu(playlistOptions, {
				title: playlist.name,
				actions: buildPlaylistActions(playlist, onPlaylistRemoved),
			});
			return;
		}

		// ── Playlist card → playlist page ────────────────
		const playlistEl = e.target.closest("[data-playlist-uuid]");
		if (playlistEl) {
			const uuid = playlistEl.dataset.playlistUuid;
			if (!uuid) {
				toast({ message: "Playlist is missing an id", type: "warning" });
				return;
			}
			viewNavigate("/playlist", { identifier: uuid });
			return;
		}

		// ── Track "⋮" menu (checked BEFORE the row click) ─
		const optionsBtn = e.target.closest("[data-track-options]");
		if (optionsBtn) {
			const uuid =
				optionsBtn.closest("[data-track-uuid]")?.dataset.trackUuid;
			const track = getItems().find((t) => t.uuid === uuid);
			if (!track) return;
			showOptionsMenu(optionsBtn, {
				title: track.title,
			actions: buildTrackActions(track, {
				section,
				onTrackRemoved,
				anchorEl: optionsBtn,
			}),
			});
			return;
		}

		// ── Track row → play the whole section as the queue ─
		const trackRow = e.target.closest("[data-track-uuid]");
		if (trackRow) {
			const items = getItems();
			const index = items.findIndex(
				(t) => t.uuid === trackRow.dataset.trackUuid,
			);
			if (index === -1) return;

			const player = store.player;
			player.ensureAudioContext(); // inside the click = iOS-safe
			player.loadQueue(items.map(toPlayerTrack), index);
			return;
		}

		// ── Followed-artist chip ─────────────────────────
		const artistChip = e.target.closest("[data-artist-uuid]");
		if (artistChip?.dataset.artistUuid) {
			viewNavigate("/profile", {
				identifier: artistChip.dataset.artistUuid,
			});
		}
	});
};

export { libraryEvents };
