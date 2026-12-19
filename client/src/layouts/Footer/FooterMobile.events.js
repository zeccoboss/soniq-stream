import { showActionSheet } from "@zecco/components/ActionSheet/ActionSheet.js";
import showPlaylistModal from "@zecco/components/PlaylistModal/PlaylistModal.js";
import { showModal } from "@zecco/components/Modal/Modal.js";
import { router } from "@zecco/routes/router.js";
import { playlistService } from "@zecco/services/api/playlist.service.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import { store } from "@zecco/store/index.js";

const promptLogin = () =>
	showModal({
		title: "Sign in to continue",
		message: "Sign in to upload tracks or create playlists.",
		type: "info",
		icon: "bi-box-arrow-in-right",
		confirmLabel: "Go to Login",
		onConfirm: () => router.navigate("/auth/login"),
	});

// Pages that show a back button instead of the bottom nav.
// Only add a path here once that page has a back button (data-back).
const HIDE_NAV_PATHS = ["/playlist", "/settings", "/notification", "/upload", "/profile"];

const syncChrome = (path) => {
	const hide = HIDE_NAV_PATHS.some(
		(p) => path === p || path.startsWith(`${p}/`),
	);
	document.getElementById("app")?.classList.toggle("no-footer", hide);
};
const updateActiveLink = (footer, path) => {
	syncChrome(path);
	const primaryPaths = ["/", "/search", "/library"];
	const activePath = primaryPaths.includes(path) ? path : null;
	footer.querySelectorAll("[data-nav-link]").forEach((link) => {
		link.classList.toggle("active-nav", link.dataset.navLink === activePath);
	});
};

export const footerMobileEvents = (footerElement) => {
	const createButton = footerElement.querySelector("#mob-new-btn");
	const initialPath = location.pathname;
	updateActiveLink(footerElement, initialPath);

	const onNavigate = (event) =>
		updateActiveLink(footerElement, event.detail?.path ?? location.pathname);
	window.addEventListener("router:navigate", onNavigate);
	createButton?.addEventListener("click", () => {
		if (!store.auth.user) return promptLogin();
		showActionSheet({
			title: "Create something",
			actions: [
				{
					label: "Upload track",
					icon: "bi-cloud-upload",
					onClick: () => router.navigate("/upload"),
				},
				{
					label: "Create playlist",
					icon: "bi-collection-play",
					onClick: () =>
						showPlaylistModal({
							onCreate: async ({ name, description, visibility }) => {
								await playlistService.create({
									name,
									description,
									visibility,
								});
								toast({
									message: `"${name}" created`,
									type: "success",
								});
								router.navigate("/library");
							},
						}),
				},
			],
		});
	});

	const observer = new MutationObserver(() => {
		if (!document.contains(footerElement)) {
			document.getElementById("app")?.classList.remove("no-footer"); // ← new line
			window.removeEventListener("router:navigate", onNavigate);
			observer.disconnect();
		}
	});
	observer.observe(document.body, { childList: true, subtree: true });
};
