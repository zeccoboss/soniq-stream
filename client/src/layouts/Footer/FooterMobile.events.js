import { showActionSheet } from "@zecco/components/ActionSheet/ActionSheet.js";
import showPlaylistModal from "@zecco/components/PlaylistModal/PlaylistModal.js";
import { showModal } from "@zecco/components/Modal/Modal.js";
import { router } from "@zecco/routes/router.js";
import { playlistService } from "@zecco/services/api/playlist.service.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import { store } from "@zecco/store/index.js";

const promptLogin = (message = "Sign in to upload tracks or create playlists.") =>
	showModal({
		title: "Sign in to continue",
		message,
		type: "info",
		icon: "bi-box-arrow-in-right",
		confirmLabel: "Go to Login",
		onConfirm: () => router.navigate("/auth/login"),
	});

// Pages that show a back button instead of the bottom nav.
// Only add a path here once that page has a back button (data-back).
const HIDE_NAV_PATHS = [
	"/playlist",
	"/settings",
	"/notification",
	"/upload",
	"/profile",
];

const syncChrome = (path) => {
	const hide = HIDE_NAV_PATHS.some(
		(p) => path === p || path.startsWith(`${p}/`),
	);
	document.getElementById("app")?.classList.toggle("no-footer", hide);
};

// Slides the single highlight pill under the active tab
const movePill = (footer) => {
	const pill = footer.querySelector(".mob-nav-pill");
	const list = footer.querySelector(".mob-footer-list");
	const active = footer.querySelector(".mob-nav-link.active-nav");
	if (!pill || !list) return;

	// no active tab (nav hidden or non-primary page): fade the pill out
	if (!active || !list.offsetWidth) {
		pill.classList.remove("is-visible");
		return;
	}

	const l = list.getBoundingClientRect();
	const a = active.getBoundingClientRect();
	pill.style.width = `${a.width}px`;
	pill.style.height = `${a.height}px`;
	pill.style.transform = `translate(${a.left - l.left}px, ${a.top - l.top}px)`;
	pill.classList.add("is-visible");

	// first placement must not animate from 0,0, so enable the transition after it
	if (!pill.classList.contains("is-animated")) {
		requestAnimationFrame(() => pill.classList.add("is-animated"));
	}
};

const updateActiveLink = (footer, path) => {
	syncChrome(path);
	const primaryPaths = ["/", "/search", "/library"];
	const activePath = primaryPaths.includes(path) ? path : null;
	footer.querySelectorAll("[data-nav-link]").forEach((link) => {
		link.classList.toggle("active-nav", link.dataset.navLink === activePath);
	});
	movePill(footer);
};

export const footerMobileEvents = (footerElement) => {
	const createButton = footerElement.querySelector("#mob-new-btn");
	const libraryLink = footerElement.querySelector("#lib-nav-link");
	libraryLink?.addEventListener("click", (event) => {
		if (store.auth.user) return;
		event.preventDefault();
		event.stopPropagation();
		promptLogin("Sign in to see your library, liked songs and playlists.");
	});
	const initialPath = location.pathname;
	updateActiveLink(footerElement, initialPath);

	// keeps the pill aligned on first show, font load, rotation, nav un-hiding
	const list = footerElement.querySelector(".mob-footer-list");
	const resizeObs = new ResizeObserver(() => movePill(footerElement));
	if (list) resizeObs.observe(list);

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
			document.getElementById("app")?.classList.remove("no-footer");
			window.removeEventListener("router:navigate", onNavigate);
			resizeObs.disconnect();
			observer.disconnect();
		}
	});
	observer.observe(document.body, { childList: true, subtree: true });
};
