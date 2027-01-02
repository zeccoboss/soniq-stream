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
	toCoverUrl,
	escapeHtml,
} from "@zecco/pages/Library/library.helpers.js";
import { requireAuth } from "@zecco/utils/require-auth.js";
import { escapeHTML } from "@zecco/utils/escape-html.js";
import { buildShareUrl } from "@zecco/utils/share-url.js";
import { isTrackLiked, toggleTrackLiked } from "@zecco/helpers/track-like.js";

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
		message: `"${escapeHTML(track.title)}" will be permanently deleted. This can't be undone.`,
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
	const isLiked = section === "liked" || isTrackLiked(track);
	const quick = [
		{
			type: "like",
			label: "Like",
			activeLabel: "Liked",
			icon: "bi-heart",
			activeIcon: "bi-heart-fill",
			liked: isLiked,
			active: isLiked,
			uuid: track?.uuid,
			uuid: track?.uuid,
			onClick: async () => {
				const liked = await toggleTrackLiked(track);
				if (liked === false && section === "liked") onTrackRemoved?.(track.uuid);
				if (liked !== null) toast({ message: liked ? "Added to Liked Songs" : "Removed from Liked Songs", type: "success" });
				return liked ?? isTrackLiked(track);
			},
		},
		{
			label: "Add to playlist",
			icon: "bi-music-note-list",
			onClick: () => openPlaylistPicker(anchorEl, track),
		},
		{ label: "Download", icon: "bi-download", onClick: () => downloadTrack(track) },
	];
	const actions = [{
		label: "Add to queue",
		icon: "bi-list-ol",
		onClick: () => notifyQueue(store.player.addToQueue(playerTrack)),
	}];
	if (playlist?.uuid) {
		actions.push({
			label: `Remove from “${escapeHtml(playlist.name || "this playlist")}”`,
			icon: "bi-dash-circle",
			danger: false,
			onClick: async () => {
				const removed = await togglePlaylistTrack(
					{ ...playlist, hasTrack: true },
					track,
				);
				if (removed) onPlaylistTrackRemoved?.(track.uuid);
			},
		});
	}
	actions.push({
		label: "Share",
		icon: "bi-share",
		onClick: () => shareTrack(track),
	});
	const user = store.auth.user;
	const isAdmin = user?.isAdmin === true || user?.roles?.some((role) => String(role).toLowerCase() === "admin");
	if (isAdmin) {
		actions.push({
			label: "Delete track",
			icon: "bi-trash",
			danger: true,
			onClick: () => deleteOwnTrack(track, onTrackRemoved),
		});
	}
	const header = {
		title: track?.title || "Untitled track",
		subtitle: track?.artist || "Unknown artist",
		cover: toCoverUrl(track?.cover),
	};
	return { header, quick, actions };
};
