/** biome-ignore-all lint/correctness/noUnusedImports: <> */
/** biome-ignore-all assist/source/organizeImports: <import sorting issues> */
import { toast } from "@zecco/components/Toast/Toast";
import showPlaylistModal from "@zecco/components/PlaylistModal/PlaylistModal";
import { showOptionsMenu } from "@zecco/components/OptionsMenu/OptionsMenu";
import { hideModal, showModal } from "@zecco/components/Modal/Modal.js";
import { playlistService } from "@zecco/services/api/playlist.service";
import { store } from "@zecco/store/";
import { viewNavigate } from "@zecco/utils/view-navigate";
import { LIBRARY_SECTIONS, toPlayerTrack } from "./library.helpers.js";
import { buildTrackActions } from "@zecco/helpers/track-options.js";
import { openSleepTimerSheet } from "@zecco/utils/sleep-timer.helper.js";
import { requireAuth } from "@zecco/utils/require-auth.js";
import { buildShareUrl } from "@zecco/utils/share-url.js";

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

const sharePlaylist = async (playlist) => {
	const url = buildShareUrl("playlist", playlist.uuid);
	try {
		if (navigator.share) {
			await navigator.share({
				title: playlist.name,
				text: `${playlist.name} — playlist on SoniqStream`,
				url,
			});
		} else {
			await navigator.clipboard.writeText(url);
		}
		if (playlist.visibility === "private") {
			toast({
				message: "This playlist is private. Only you can open this link.",
				type: "warning",
			});
		} else if (!navigator.share) {
			toast({ message: "Link copied", type: "success" });
		}
	} catch (error) {
		if (error?.name !== "AbortError")
			toast({ message: "Couldn't share this playlist", type: "error" });
	}
};

const buildPlaylistActions = (playlist, onPlaylistRemoved, queueSource) => [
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
				store.player.loadQueue(tracks.map(toPlayerTrack), 0, queueSource);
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
		label: "Share",
		icon: "bi-share",
		onClick: () => sharePlaylist(playlist),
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
	const queueSource = LIBRARY_SECTIONS[section]?.title ?? "Your Playlists";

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
			openSleepTimerSheet();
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
				visibility: playlistEl.dataset.playlistVisibility || "",
			};
			showOptionsMenu(playlistOptions, {
				title: playlist.name,
				actions: buildPlaylistActions(playlist, onPlaylistRemoved, queueSource),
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
			player.loadQueue(items.map(toPlayerTrack), index, queueSource);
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
