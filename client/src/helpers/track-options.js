/** biome-ignore-all assist/source/organizeImports: <> */
import { toast } from "@zecco/components/Toast/Toast";
import showPlaylistModal from "@zecco/components/PlaylistModal/PlaylistModal";
import { showOptionsMenu } from "@zecco/components/OptionsMenu/OptionsMenu";
import { hideModal, showModal } from "@zecco/components/Modal/Modal.js";
import { playlistService } from "@zecco/services/api/playlist.service";
import { trackService } from "@zecco/services/api/track.service";
import { store } from "@zecco/store/";
import {
	toPlayerTrack,
	escapeHtml,
} from "@zecco/pages/Library/library.helpers.js";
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

const shareTrack = async (track) => {
	const url = buildShareUrl("track", track.uuid);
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
		trackService.shareTrack(track.uuid, {}).catch(() => {});
	} catch (err) {
		if (err?.name !== "AbortError")
			toast({ message: "Couldn't share this track", type: "error" });
	}
};

const removeFromLiked = async (track, onTrackRemoved) => {
	try {
		if (!requireAuth("like tracks")) return;
		const res = await trackService.likeTrack(track.uuid);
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

const safeFileName = (value = "") =>
	value.replace(/[\\/:*?"<>|]/g, "").trim() || "track";

const downloadTrack = async (track) => {
	try {
		if (!requireAuth("download songs")) return;

		const res = await trackService.getDownloadUrl(track.uuid);
		const url = res?.data?.downloadUrl;
		if (!url) throw new Error("No download url");
		const link = document.createElement("a");
		link.href = url;
		link.download = `${safeFileName(track.artist)} - ${safeFileName(track.title)}`;
		link.rel = "noopener";
		document.body.appendChild(link);
		link.click();
		link.remove();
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
		return true;
	} catch {
		toast({ message: "Couldn't update that playlist", type: "error" });
		return false;
	}
};

const toggleTrackLike = async (track) => {
	if (!requireAuth("like tracks")) return;
	try {
		const result = await trackService.likeTrack(track.uuid);
		toast({
			message: result?.liked ? "Added to Liked Songs" : "Removed from Liked Songs",
			type: "success",
		});
	} catch {
		toast({ message: "Couldn't update your likes", type: "error" });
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
		if (!lists.length) return createAndAdd();
		showOptionsMenu(anchorEl, {
			title: "Add to playlist",
			actions: [
				...lists.map((playlist) => ({
					label: `${playlist.hasTrack ? "Remove from" : "Add to"} “${escapeHtml(playlist.name)}”`,
					icon: playlist.hasTrack
						? "bi-check-circle-fill"
						: "bi-plus-circle",
					onClick: () => togglePlaylistTrack(playlist, track),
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

export const buildTrackActions = (
	track,
	{ section, onTrackRemoved, onPlaylistTrackRemoved, anchorEl, playlist } = {},
) => {
	const playerTrack = toPlayerTrack(track);
	const artistUuid = track?.user?.uuid;
	const actions = [
		{
			label: "Add to queue",
			icon: "bi-list-ol",
			onClick: () => notifyQueue(store.player.addToQueue(playerTrack)),
		},
	];
	if (playlist?.uuid) {
		actions.push({
			label: `Remove from “${escapeHtml(playlist.name || "this playlist")}”`,
			icon: "bi-dash-circle",
			danger: true,
			onClick: async () => {
				const removed = await togglePlaylistTrack(
					{ ...playlist, hasTrack: true },
					track,
				);
				if (removed) onPlaylistTrackRemoved?.(track.uuid);
			},
		});
	} else {
		actions.push({
			label: "Add to playlist",
			icon: "bi-music-note-list",
			onClick: () => openPlaylistPicker(anchorEl, track),
		});
	}
	if (section !== "liked") {
		actions.push({
			label: "Like track",
			icon: "bi-heart",
			onClick: () => toggleTrackLike(track),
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
	if (isOwn)
		actions.push({
			label: "Delete track",
			icon: "bi-trash",
			danger: true,
			onClick: () => deleteOwnTrack(track, onTrackRemoved),
		});
	return actions;
};
