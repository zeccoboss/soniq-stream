import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { getOverlay } from "@zecco/layouts/Overlay/Overlay.js";
import { showActionSheet } from "@zecco/components/ActionSheet/ActionSheet.js";
import { showTrackSheet } from "@zecco/components/TrackSheet/TrackSheet.js";
import "./OptionsMenu.styles.css";

let isOpen = false;
let cleanup = null;
let closeToken = 0; // lets a late "wipe" timer know a newer menu has opened

export const hideOptionsMenu = (afterClose) => {
	if (!isOpen) {
		afterClose?.();
		return;
	}
	isOpen = false; // flip first so reopening during the fade isn't blocked
	cleanup?.();
	cleanup = null;

	const overlay = getOverlay();
	overlay?.querySelector(".options-menu")?.classList.add("options-menu--out");

	const token = ++closeToken;
	setTimeout(() => {
		if (token === closeToken && overlay) {
			overlay.classList.remove("overlay--visible", "overlay--transparent");
			overlay.innerHTML = "";
		}
		afterClose?.(); // runs AFTER the overlay is free, so modals survive
	}, 150);
};

const positionMenu = (menu, anchorEl) => {
	const rect = anchorEl.getBoundingClientRect();
	const menuRect = menu.getBoundingClientRect();
	const margin = 8;

	let top = rect.bottom + margin;
	let left = rect.right - menuRect.width;

	if (top + menuRect.height > window.innerHeight - margin) {
		top = rect.top - menuRect.height - margin;
	}
	left = Math.max(
		margin,
		Math.min(left, window.innerWidth - menuRect.width - margin),
	);

	menu.style.top = `${top}px`;
	menu.style.left = `${left}px`;
};

export const showOptionsMenu = (
	anchorEl,
	{ title = null, header = null, quick = null, actions = [] } = {},
) => {
	if (!anchorEl || (!actions.length && !quick?.length)) return;

	if (mobileScreen.matches) {
		if (header && quick) showTrackSheet({ header, quick, actions });
		else showActionSheet({ title, actions });
		return;
	}
	const quickActions = quick?.length
		? quick
				.filter((action) => !action.unavailable && action.available !== false)
				.map((action) => ({
					...action,
					label: action.liked
						? action.activeLabel || action.label
						: action.inactiveLabel || action.label,
					icon: action.liked
						? action.activeIcon || action.icon
						: action.inactiveIcon || action.icon,
				}))
		: [];
	const menuActions = quickActions.length
		? [...quickActions, ...actions]
		: actions;

	if (isOpen) {
		cleanup?.(); // replace the open menu instantly
		cleanup = null;
	}
	closeToken++; // cancels any pending wipe from a menu that just closed
	isOpen = true;

	const overlay = getOverlay();
	overlay.innerHTML = "";
	overlay.classList.add("overlay--visible", "overlay--transparent");

	const menu = document.createElement("div");
	menu.className = "options-menu";
	menu.setAttribute("role", "menu");
	menu.innerHTML = menuActions
		.map(
			(a, i) => a.type === "divider"
				? '<div class="options-menu-divider" role="separator"></div>'
				: `
		<button class="options-menu-item ${a.danger ? "options-menu-item--danger" : ""}" data-option-index="${i}" type="button">
			<i class="bi ${a.icon}"></i>
			<span>${a.label}</span>
		</button>`,
		)
		.join("");

	menu.querySelectorAll("[data-option-index]").forEach((btn) => {
		btn.addEventListener("click", () => {
			const action = menuActions[Number(btn.dataset.optionIndex)];
			hideOptionsMenu(() => action?.onClick?.());
		});
	});

	overlay.appendChild(menu);
	positionMenu(menu, anchorEl);

	const onBackdropClick = (e) => {
		if (e.target === overlay) hideOptionsMenu();
	};
	const onScroll = (e) => {
		if (menu.contains(e.target)) return; // scrolling the menu itself
		hideOptionsMenu();
	};
	const onKeyDown = (e) => {
		if (e.key === "Escape") hideOptionsMenu();
	};

	overlay.addEventListener("click", onBackdropClick);
	window.addEventListener("scroll", onScroll, { capture: true });
	document.addEventListener("keydown", onKeyDown);

	cleanup = () => {
		overlay.removeEventListener("click", onBackdropClick);
		window.removeEventListener("scroll", onScroll, { capture: true });
		document.removeEventListener("keydown", onKeyDown);
	};
};

export default showOptionsMenu;
