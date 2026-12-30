import { store } from "@zecco/store/";
import { playlistService } from "@zecco/services/api/playlist.service.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import { viewNavigate } from "@zecco/utils/view-navigate.js";
import { requireAuth } from "@zecco/utils/require-auth.js";
import { showOptionsMenu } from "@zecco/components/OptionsMenu/OptionsMenu.js";
import { sharePlaylist } from "@zecco/helpers/share.js";
import { buildTrackActions } from "@zecco/helpers/track-options.js";
import { toPlayerTrack } from "@zecco/pages/Library/library.helpers.js";
import { toggleTrackLiked } from "@zecco/helpers/track-like.js";
import { router } from "@zecco/routes/router.js";
import { showPlaylistEditModal } from "@zecco/components/PlaylistEditModal/PlaylistEditModal.js";

export const playlistEvents = (root, { playlist, setPlaylist }) => {
	// ── Save / unsave (hidden entirely for the owner — see template) ──
	const saveBtn = root.querySelector("[data-playlist-save-btn]");
	saveBtn?.addEventListener("click", async () => {
		if (!requireAuth("save playlists")) return;
		if (saveBtn.disabled) return;
		saveBtn.disabled = true;

		const wasSaved = playlist.viewer.hasSaved;
		setPlaylist({ viewer: { ...playlist.viewer, hasSaved: !wasSaved } });

		try {
			await playlistService.toggleSave(playlist.uuid);
		} catch (err) {
			setPlaylist({ viewer: { ...playlist.viewer, hasSaved: wasSaved } }); // revert
			toast({
				message: err.message || "Couldn't update saved playlists.",
				type: "error",
			});
		} finally {
			saveBtn.disabled = false;
		}
	});

	// ── Creator name/avatar → their profile ──
	root
		.querySelector("[data-playlist-creator]")
		?.addEventListener("click", () => {
			if (!playlist.user?.uuid) return;
			viewNavigate("/profile", { identifier: playlist.user.uuid });
		});

	const playableTracks = (playlist.trackIds ?? []).map(toPlayerTrack);

	// Track menus take precedence over the row's play action.
	root.querySelectorAll("[data-playlist-track-options]").forEach((button) => {
		button.addEventListener("click", (event) => {
			event.stopPropagation();
			const row = button.closest("[data-playlist-track-index]");
			const track = playlist.trackIds?.[Number(row?.dataset.playlistTrackIndex)];
			if (!track) return;
			showOptionsMenu(button, {
				...buildTrackActions(track, {
					section: "playlists",
					anchorEl: button,
					playlist: { uuid: playlist.uuid, name: playlist.name },
					onPlaylistTrackRemoved: (uuid) =>
						setPlaylist({
							trackIds: playlist.trackIds.filter((item) => item.uuid !== uuid),
						}),
				}),
			});
		});
	});

	// ── Track rows → load the whole playlist as the queue, start at click ──
	root.querySelectorAll("[data-playlist-track-index]").forEach((row) => {
		row.querySelector("[data-track-like]")?.addEventListener("click", async (event) => {
			event.stopPropagation();
			const track = playlist.trackIds?.[Number(row.dataset.playlistTrackIndex)];
			if (track) await toggleTrackLiked(track);
		});
		row.addEventListener("click", () => {
			const index = Number(row.dataset.playlistTrackIndex);
			store.player.ensureAudioContext();
			store.player.loadQueue(playableTracks, index, playlist.name);
		});
	});

	root.querySelector("[data-playlist-play]")?.addEventListener("click", () => {
		if (!playableTracks.length) return;
		store.player.ensureAudioContext();
		store.player.loadQueue(playableTracks, 0, playlist.name);
	});

	root.querySelector("[data-playlist-shuffle]")?.addEventListener("click", () => {
		if (!playableTracks.length) return;
		const startIndex = Math.floor(Math.random() * playableTracks.length);
		store.player.ensureAudioContext();
		store.player.loadQueue(playableTracks, startIndex, playlist.name);
		if (!store.player.isShuffle) store.player.toggleShuffle();
	});

	const share = () =>
		sharePlaylist({
			uuid: playlist.uuid,
			name: playlist.name,
			visibility: playlist.visibility,
		});
	root.querySelector("[data-playlist-share]")?.addEventListener("click", share);
	root.querySelector("[data-playlist-edit]")?.addEventListener("click", () => {
		showPlaylistEditModal({
			playlist,
			onSave: async ({ name, description, visibility }) => {
				const response = await playlistService.update(playlist.uuid, {
					name,
					description,
					visibility,
				});
				if (response?.success === false) {
					throw new Error(response.message || "Couldn't update this playlist.");
				}
				const updated = response?.data ?? {};
				setPlaylist({
					name: updated.name ?? name,
					description: updated.description ?? description,
					visibility: updated.visibility ?? visibility,
				});
			},
			onDelete: async () => {
				const response = await playlistService.deletePlaylist(playlist.uuid);
				if (response?.success === false) {
					throw new Error(response.message || "Couldn't delete this playlist.");
				}
				router.navigate("/library");
			},
		});
	});
	root.querySelector("[data-playlist-more]")?.addEventListener("click", (event) => {
		showOptionsMenu(event.currentTarget, {
			title: playlist.name,
			actions: [{ label: "Share", icon: "bi-share", onClick: share }],
		});
	});

	// ── Retry (error state) ──
	root
		.querySelector("[data-playlist-retry]")
		?.addEventListener("click", () => {
			root.dispatchEvent(
				new CustomEvent("playlist:retry", { bubbles: true }),
			);
		});
};
