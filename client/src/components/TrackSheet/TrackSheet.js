import defaultCover from "@zecco/assets/images/track-cover.png";
import { getOverlay } from "@zecco/layouts/Overlay/Overlay.js";
import { hideActionSheet } from "@zecco/components/ActionSheet/ActionSheet.js";
import { pushOverlay, closeOverlay, forgetOverlay } from "@zecco/core/overlay-history.js";
import { paintTrackLike, TRACK_LIKED_CHANGED } from "@zecco/helpers/track-like.js";
import "./TrackSheet.styles.css";

let activeSheet = null;
let closeTimer = null;
let cleanupHandlers = null;
let overlayObserver = null;
let historyDismiss = null;
let previousBodyOverflow = "";

const escapeHtml = (value = "") =>
	String(value)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");

const quickActive = (tile) => !!(tile.active ?? tile.liked);

const quickIcon = (tile, active) =>
	active
		? tile.activeIcon || tile.iconActive || tile.icon
		: tile.inactiveIcon || tile.iconInactive || tile.icon;

const quickLabel = (tile, active) =>
	active
		? tile.activeLabel || tile.label
		: tile.inactiveLabel || tile.label;

const renderQuick = (tile, index) => {
	const active = quickActive(tile);
	const toggle = tile.toggle || tile.type === "like";
	return `
		<button class="track-sheet-tile ${active ? "is-liked" : ""}" data-quick-index="${index}" type="button" ${toggle ? `aria-pressed="${active}"` : ""}>
			<i class="bi ${quickIcon(tile, active)}" aria-hidden="true"></i>
			<span>${escapeHtml(quickLabel(tile, active))}</span>
		</button>
	`;
};

const setQuickState = (button, tile, active) => {
	tile.active = active;
	if (tile.type === "like") tile.liked = active;
	button.classList.toggle("is-liked", active);
	button.setAttribute("aria-pressed", String(active));
	button.querySelector("i").className = `bi ${quickIcon(tile, active)}`;
	button.querySelector("span").textContent = quickLabel(tile, active);
};

const detachIfReplaced = (overlay) => {
	if (!activeSheet || overlay.contains(activeSheet)) return;
	activeSheet = null;
	clearTimeout(closeTimer);
	cleanupHandlers?.();
	cleanupHandlers = null;
	if (historyDismiss) forgetOverlay(historyDismiss);
	historyDismiss = null;
	document.body.style.overflow = previousBodyOverflow;
	overlayObserver?.disconnect();
	overlayObserver = null;
};

export const hideTrackSheet = (onHidden = null, { immediate = false } = {}) => {
	const sheet = activeSheet;
	if (!sheet) {
		onHidden?.();
		return;
	}
	const overlay = getOverlay();
	activeSheet = null;
	if (historyDismiss) {
		if (immediate) forgetOverlay(historyDismiss);
		else closeOverlay(historyDismiss);
		historyDismiss = null;
	}
	cleanupHandlers?.();
	cleanupHandlers = null;
	overlayObserver?.disconnect();
	overlayObserver = null;
	clearTimeout(closeTimer);
	if (!immediate) sheet.classList.add("track-sheet--out");
	closeTimer = setTimeout(() => {
		if (overlay?.contains(sheet)) {
			sheet.remove();
			overlay.classList.remove("overlay--visible", "overlay--bottom");
		}
		document.body.style.overflow = previousBodyOverflow;
		onHidden?.();
	}, immediate ? 160 : 200);
};

const mountTrackSheet = ({ header, quick, actions }) => {
	const overlay = getOverlay();
	if (!overlay) return;
	if (activeSheet) hideTrackSheet();
	clearTimeout(closeTimer);
	overlay.innerHTML = "";
	const usableQuick = quick.filter(
		(tile) =>
			tile &&
			!tile.unavailable &&
			tile.available !== false &&
			!tile.hidden &&
			typeof tile.onClick === "function",
	);
	const sheet = document.createElement("section");
	sheet.className = "track-sheet";
	sheet.setAttribute("role", "dialog");
	sheet.setAttribute("aria-label", `${header.title || "Track"} actions`);
	sheet.innerHTML = `
		<div class="track-sheet-topbar"><button class="track-sheet-close" type="button" aria-label="Close track options"><i class="bi bi-chevron-down"></i></button></div>
		<div class="track-sheet-scroll">
			<div class="track-sheet-hero">
				<img class="track-sheet-cover" src="${escapeHtml(header.cover || defaultCover)}" alt="" onerror="this.onerror=null;this.src='${defaultCover}'" />
				<h2 class="track-sheet-title">${escapeHtml(header.title || "Untitled track")}</h2>
				<p class="track-sheet-subtitle">${escapeHtml(header.subtitle || "Unknown artist")}</p>
			</div>
			${usableQuick.length ? `<div class="track-sheet-quick" style="--track-sheet-quick-count:${usableQuick.length}">${usableQuick.map(renderQuick).join("")}</div>` : ""}
			<div class="track-sheet-actions">
				${actions.filter((action) => action.type !== "divider").map((action, index) => `<button class="track-sheet-action ${action.danger ? "track-sheet-action--danger" : ""}" data-action-index="${index}" type="button"><i class="bi ${action.icon}" aria-hidden="true"></i><span>${escapeHtml(action.label)}</span></button>`).join("")}
			</div>
		</div>
	`;
	activeSheet = sheet;
	previousBodyOverflow = document.body.style.overflow;
	document.body.style.overflow = "hidden";
	sheet.querySelector(".track-sheet-close").addEventListener("click", () => hideTrackSheet());

	sheet.querySelectorAll("[data-quick-index]").forEach((button) => {
		const tile = usableQuick[Number(button.dataset.quickIndex)];
		button.addEventListener("click", async () => {
			if (tile.toggle || tile.type === "like") {
				button.disabled = true;
				try {
					button.classList.add("track-sheet-pop");
					const active = await tile.onClick();
					if (typeof active === "boolean") {
						setQuickState(button, tile, active);
						button.classList.toggle("is-liked", active);
						button.querySelector("span").textContent = active ? "Liked" : "Like";
					}
				} finally {
					button.disabled = false;
					setTimeout(() => button.classList.remove("track-sheet-pop"), 200);
				}
				return;
			}
			hideTrackSheet(() => tile.onClick());
		});
	});
	sheet.querySelectorAll("[data-action-index]").forEach((button) => {
		button.addEventListener("click", () => {
			const action = actions.filter((item) => item.type !== "divider")[Number(button.dataset.actionIndex)];
			hideTrackSheet(() => action?.onClick?.());
		});
	});

	overlay.appendChild(sheet);
	overlay.classList.add("overlay--visible", "overlay--bottom");

	const onBackdropClick = (event) => {
		if (event.target === overlay) hideTrackSheet();
	};
	const onKeyDown = (event) => {
		if (event.key === "Escape") hideTrackSheet();
	};
	const handleDragStart = (event) => {
		if (event.button !== 0 || event.target.closest(".track-sheet-close")) return;
		event.preventDefault();
		const target = event.currentTarget;
		const pointerId = event.pointerId;
		const startY = event.clientY;
		let lastY = startY;
		let lastTime = performance.now();
		let distance = 0;
		let velocity = 0;
		sheet.style.animation = "none";
		sheet.style.transition = "none";
		target.setPointerCapture(pointerId);
		const move = (e) => {
			if (e.pointerId !== pointerId) return;
			const now = performance.now();
			distance = Math.max(0, e.clientY - startY);
			velocity = (e.clientY - lastY) / Math.max(1, now - lastTime);
			lastY = e.clientY;
			lastTime = now;
			sheet.style.transform = `translateY(${distance}px)`;
		};
		const end = (e) => {
			if (e.pointerId !== pointerId) return;
			target.removeEventListener("pointermove", move);
			target.removeEventListener("pointerup", end);
			target.removeEventListener("pointercancel", end);
			if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
		const finalDelta = e.clientY - lastY;
		if (finalDelta) velocity = finalDelta / Math.max(1, performance.now() - lastTime);
		distance = Math.max(distance, e.clientY - startY);
			if (distance > 120 || (distance > 0 && velocity > 0.65)) {
				sheet.style.transition = "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
				sheet.style.transform = "translateY(100%)";
				hideTrackSheet();
				return;
			}
			sheet.style.transition = "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
			sheet.style.transform = "translateY(0)";
			sheet.addEventListener("transitionend", () => {
				sheet.style.removeProperty("transition");
				sheet.style.removeProperty("transform");
				sheet.style.removeProperty("animation");
			}, { once: true });
		};
		target.addEventListener("pointermove", move);
		target.addEventListener("pointerup", end);
		target.addEventListener("pointercancel", end);
	};
	const scroller = sheet.querySelector(".track-sheet-scroll");
	let touchStartY = 0;
	let touchStartTime = 0;
	let touchLastY = 0;
	const onTouchStart = (event) => {
		touchStartY = event.touches[0]?.clientY ?? 0;
		touchLastY = touchStartY;
		touchStartTime = performance.now();
	};
	const onTouchMove = (event) => {
		const y = event.touches[0]?.clientY ?? touchStartY;
		if (scroller.scrollTop === 0 && y > touchStartY + 8) {
			event.preventDefault();
			sheet.style.animation = "none";
			sheet.style.transition = "none";
			sheet.style.transform = `translateY(${y - touchStartY}px)`;
		}
		touchLastY = y;
	};
	const onTouchEnd = () => {
		const distance = touchLastY - touchStartY;
		if (distance <= 8 || !sheet.style.transform) return;
		const velocity = distance / Math.max(1, performance.now() - touchStartTime);
		if (distance > 120 || velocity > 0.65) {
			sheet.style.transition = "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
			sheet.style.transform = "translateY(100%)";
			hideTrackSheet();
		} else {
			sheet.style.transition = "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
			sheet.style.transform = "translateY(0)";
			setTimeout(() => { if (activeSheet === sheet) { sheet.style.removeProperty("transition"); sheet.style.removeProperty("transform"); sheet.style.removeProperty("animation"); } }, 200);
		}
	};
	scroller.addEventListener("touchstart", onTouchStart, { passive: true });
	scroller.addEventListener("touchmove", onTouchMove, { passive: false });
	scroller.addEventListener("touchend", onTouchEnd, { passive: true });

	const dragTargets = sheet.querySelectorAll(".track-sheet-topbar, .track-sheet-hero");
	dragTargets.forEach((target) => target.addEventListener("pointerdown", handleDragStart));
	overlay.addEventListener("click", onBackdropClick);
	document.addEventListener("keydown", onKeyDown);
	cleanupHandlers = () => {
		dragTargets.forEach((target) => target.removeEventListener("pointerdown", handleDragStart));
		scroller.removeEventListener("touchstart", onTouchStart);
		scroller.removeEventListener("touchmove", onTouchMove);
		scroller.removeEventListener("touchend", onTouchEnd);
		overlay.removeEventListener("click", onBackdropClick);
		document.removeEventListener("keydown", onKeyDown);
	};
	overlayObserver = new MutationObserver(() => {
		if (activeSheet && overlay.querySelector(".action-sheet")) activeSheet.remove();
		detachIfReplaced(overlay);
	});
	overlayObserver.observe(overlay, { childList: true, subtree: true });
	historyDismiss = () => hideTrackSheet();
	pushOverlay(historyDismiss);
	const onLikedChanged = ({ detail }) => {
		const likeTile = usableQuick.find((tile) => tile.type === "like");
		if (!likeTile || detail?.uuid !== likeTile.uuid) return;
		likeTile.liked = detail.liked;
		const button = [...sheet.querySelectorAll("[data-quick-index]")].find((item) => usableQuick[Number(item.dataset.quickIndex)] === likeTile);
		if (button) {
			paintTrackLike(button, detail.liked);
			button.querySelector("span").textContent = detail.liked ? "Liked" : "Like";
		}
	};
	window.addEventListener(TRACK_LIKED_CHANGED, onLikedChanged);
	const oldCleanup = cleanupHandlers;
	cleanupHandlers = () => { oldCleanup?.(); window.removeEventListener(TRACK_LIKED_CHANGED, onLikedChanged); };
};

export const showTrackSheet = ({ header = {}, quick = [], actions = [] } = {}) => {
	const overlay = getOverlay();
	if (!overlay) return;
	const open = () => mountTrackSheet({ header, quick, actions });
	if (overlay.querySelector(".action-sheet")) {
		hideActionSheet(open, { immediate: true });
		return;
	}
	if (activeSheet) {
		hideTrackSheet(open);
		return;
	}
	open();
};
