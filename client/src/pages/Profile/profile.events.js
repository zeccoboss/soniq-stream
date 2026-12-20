// @zecco/features/profile/profile.events.js
import { networkHandler } from "@zecco/core/network-handler.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import { socialService } from "@zecco/services/api/social.service";
import showPlaylistModal from "@zecco/components/PlaylistModal/PlaylistModal";
import { playlistService } from "@zecco/services/api/playlist.service";
import { logger } from "@zecco/core/logger";
import { wirePlaylistCardClicks } from "@zecco/components/PlaylistCard/PlaylistCard";
import { wireTrackCardClicks } from "@zecco/components/TrackCard/TrackCard";
import { trackService } from "@zecco/services/api/track.service.js";
import meService from "@zecco/services/api/me.service.js";
import { store } from "@zecco/store/index.js";

export const profileEvents = (root, { state, data, setState, setData }) => {
	if (root.hasAttribute("data-events-bound")) return;
	root.setAttribute("data-events-bound", "true");

	wirePlaylistCardClicks(root);
	wireTrackCardClicks(root, {
		tracks: data.tracks ?? [],
		onLikeToggle: (track) => trackService.toggleLike(track.uuid),
	});

	// ── Tab Switching Helper ──
	const switchTab = (clickedTab, isMobile) => {
		const tabClass = isMobile ? ".profile-mob-tab" : ".profile-tab";
		const panelClass = isMobile ? ".profile-mob-panel" : ".profile-panel";
		const activePanelClass = isMobile
			? "active-profile-mob-panel"
			: "active-profile-panel";

		const targetTab = clickedTab.dataset.tab;
		if (!targetTab) return;

		// Update Tab UI
		root
			.querySelectorAll(tabClass)
			.forEach((tab) => tab.classList.remove("active"));
		clickedTab.classList.add("active");

		// Update Panel UI
		root.querySelectorAll(panelClass).forEach((panel) => {
			if (panel.dataset.panel === targetTab) {
				panel.classList.add(activePanelClass);
			} else {
				panel.classList.remove(activePanelClass);
			}
		});
	};

	// ── Image Upload Handler (Optimistic UI) ──
	const handleImageUpload = async (e, type, isMobile) => {
		const input = e.target;
		const file = input.files?.[0];
		if (!file) return;

		// 1. Strict Network Check (Stop flow if offline)
		if (networkHandler.getStatus() === "offline") {
			toast({
				message: `Cannot update ${type} photo while offline. Please check your connection.`,
				type: "error",
				duration: 4000,
			});
			input.value = ""; // Clear the input so it can be re-triggered later
			return;
		}

		const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
		const maxSize = 5 * 1024 * 1024; // must match the server cap in images.route.js
		if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
			toast({ message: "Use a JPEG, PNG or WebP image.", type: "warning" });
			input.value = "";
			return;
		}
		if (file.size > maxSize) {
			toast({ message: "Images must be 5 MB or smaller.", type: "warning" });
			input.value = "";
			return;
		}

		const currentData = root.__profileData ?? data;
		const previousUrl =
			type === "cover"
				? currentData.user?.banner?.url
				: currentData.user?.avatar?.url;
		let objectUrl = null;
		try {
			// 2. Create Object URL for instant preview
			objectUrl = URL.createObjectURL(file);

			// 3. Resolve target DOM elements based on layout
			const imgId = isMobile
				? type === "cover"
					? "#profile-mob-cover-img"
					: "#profile-mob-avatar-img"
				: type === "cover"
					? "#profile-cover-img"
					: "#profile-avatar-img";

			const fallbackId = isMobile
				? "#profile-mob-avatar-fallback"
				: "#profile-avatar-fallback";

			const imgEl = root.querySelector(imgId);
			if (imgEl) {
				imgEl.src = objectUrl;
				imgEl.style.display = "block"; // Ensure it's visible if it previously errored out
			}

			// If it's an avatar, hide the text fallback since we now have an image
			if (type === "avatar") {
				const fallbackEl = root.querySelector(fallbackId);
				if (fallbackEl) fallbackEl.style.display = "none";
			}

			const response = await meService.updateImage(
				type === "cover" ? "banner" : "avatar",
				file,
			);
			const image = response?.data?.data ?? response?.data;
			if (!image?.url)
				throw new Error(response?.message || "Image upload failed.");
			const field = type === "cover" ? "banner" : "avatar";
			const nextUser = { ...currentData.user, [field]: image };
			await setData({ user: nextUser });
			if (currentData.isOwner && store?.auth?.user)
				store.auth.updateUser({ [field]: image });
			toast({
				message: `${type === "cover" ? "Cover" : "Profile"} photo updated successfully.`,
				type: "success",
			});
			URL.revokeObjectURL(objectUrl);
		} catch (err) {
			if (objectUrl) URL.revokeObjectURL(objectUrl);
			const imgEl = root.querySelector(
				isMobile
					? type === "cover"
						? "#profile-mob-cover-img"
						: "#profile-mob-avatar-img"
					: type === "cover"
						? "#profile-cover-img"
						: "#profile-avatar-img",
			);
			if (imgEl && previousUrl) imgEl.src = previousUrl;
			console.error("Image upload error:", err);
			toast({
				message: err?.message || `Failed to upload ${type} image.`,
				type: "error",
			});
		} finally {
			input.value = "";
		}
	};

	// ── Master Change Handler (For Hidden File Inputs) ──
	root.addEventListener("change", (e) => {
		const targetId = e.target.id;

		if (targetId === "profile-cover-input")
			handleImageUpload(e, "cover", false);
		if (targetId === "profile-mob-cover-input")
			handleImageUpload(e, "cover", true);

		if (targetId === "profile-avatar-input")
			handleImageUpload(e, "avatar", false);
		if (targetId === "profile-mob-avatar-input")
			handleImageUpload(e, "avatar", true);
	});

	// ── Master Click Handler ──
	root.addEventListener("click", async (e) => {
		// 1. Tabs
		const desktopTab = e.target.closest(".profile-tab");
		if (desktopTab) {
			switchTab(desktopTab, false);
			return;
		}
		const mobileTab = e.target.closest(".profile-mob-tab");
		if (mobileTab) {
			switchTab(mobileTab, true);
			return;
		}

		// 2. Edit Profile Navigation
		const editBtn = e.target.closest(
			"#profile-edit-btn, #profile-mob-edit-btn",
		);
		if (editBtn) {
			toast({
				message: "Opening profile editor...",
				type: "info",
				duration: 1500,
			});
			// You can trigger router navigation here later: window.location.href = '/settings/profile'
			return;
		}

		// 3. Follow / Unfollow Action
		const followBtn = e.target.closest(
			"#profile-follow-btn, #profile-mob-follow-btn",
		);
		if (followBtn) {
			if (networkHandler.getStatus() === "offline") {
				toast({
					message: "Internet connection required to follow users.",
					type: "warning",
				});
				return;
			}

			// Continue to the API-backed handler below.
		}

		// 4. Image Upload Triggers (Proxying clicks to hidden inputs)
		const coverEditBtn = e.target.closest("#profile-cover-edit-btn");
		if (coverEditBtn) {
			root.querySelector("#profile-cover-input")?.click();
			return;
		}
		const mobCoverEditBtn = e.target.closest("#profile-mob-cover-edit-btn");
		if (mobCoverEditBtn) {
			root.querySelector("#profile-mob-cover-input")?.click();
			return;
		}

		const avatarEditBtn = e.target.closest("#profile-avatar-edit-btn");
		if (avatarEditBtn) {
			root.querySelector("#profile-avatar-input")?.click();
			return;
		}
		const mobAvatarEditBtn = e.target.closest("#profile-mob-avatar-edit-btn");
		if (mobAvatarEditBtn) {
			root.querySelector("#profile-mob-avatar-input")?.click();
			return;
		}

		// 5. Create Playlist (Empty State action)
		const createPlaylistBtn = e.target.closest(
			"#profile-create-playlist-btn, #profile-mob-create-playlist-btn",
		);
		if (createPlaylistBtn) {
			showPlaylistModal({
				onCreate: async ({ name, description, visibility }) => {
					const res = await playlistService.create({
						name,
						description,
						visibility,
					});
					logger.debug("Playlist created:", res);
					const newPlaylist = res?.data;
					if (newPlaylist) {
						await setData({
							playlists: [newPlaylist, ...(data.playlists ?? [])],
						});
					}
					toast({ message: `"${name}" created`, type: "success" });
				},
			});
			return;
		}

		// 6. Error State Retry
		const retryBtn = e.target.closest(
			"#profile-retry-btn, #profile-mob-retry-btn",
		);
		if (retryBtn) {
			if (networkHandler.getStatus() === "offline") {
				toast({
					message: "Still offline. Reconnect and try again.",
					type: "error",
				});
				return;
			}
			toast({ message: "Retrying connection...", type: "info" });
			setState("skeleton"); // Bubbles back to ProfilePage.js to re-fetch
			return;
		}

		if (followBtn) {
			const currentData = root.__profileData ?? data;
			if (followBtn.disabled) return;
			if (networkHandler.getStatus() === "offline") {
				toast({
					message: "Internet connection required to follow users.",
					type: "warning",
				});
				return;
			}

			const wasFollowing = followBtn.classList.contains("following");
			followBtn.disabled = true;

			// Optimistic UI
			followBtn.classList.toggle("following");
			followBtn.innerHTML = wasFollowing
				? '<i class="bi bi-person-plus"></i> Follow'
				: '<i class="bi bi-person-check-fill"></i> Following';

			try {
				wasFollowing
					? await socialService.unfollow(currentData.user.uuid)
					: await socialService.follow(currentData.user.uuid);

				setData({
					isFollowingViewer: !wasFollowing,
					user: {
						...currentData.user,
						followersCount: Math.max(
							0,
							(currentData.user.followersCount ?? 0) +
								(wasFollowing ? -1 : 1),
						),
					},
				});

				toast({
					message: wasFollowing ? "Unfollowed user" : "Following user!",
					type: wasFollowing ? "info" : "success",
				});
			} catch (err) {
				// Revert on failure
				followBtn.classList.toggle("following");
				followBtn.innerHTML = wasFollowing
					? '<i class="bi bi-person-check-fill"></i> Following'
					: '<i class="bi bi-person-plus"></i> Follow';
				toast({
					message: err.message || "Couldn't update follow status.",
					type: "error",
				});
			} finally {
				followBtn.disabled = false;
			}
			return;
		}
	});
};
