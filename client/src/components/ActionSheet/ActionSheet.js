import { getOverlay } from "@zecco/layouts/Overlay/Overlay.js";
import defaultCover from "@zecco/assets/images/track-cover.png";
import "./ActionSheet.styles.css";

/**
 * ActionSheet — bottom-sheet action picker, mounted into the same
 * shared overlay as Modal.js. Generic on purpose: pass any list of
 * { label, icon, onClick } — not tied to playlist/upload specifically.
 *
 * Usage:
 *   showActionSheet({
 *     title: "Add something new",
 *     actions: [
 *       { label: "Create Playlist", icon: "bi-collection-play", onClick: () => ... },
 *       { label: "Upload Track", icon: "bi-cloud-upload", onClick: () => router.navigate("/upload") },
 *     ],
 *   });
 */

let isOpen = false;
let closeTimer = null;
let cleanupDismissHandlers = null;

export const hideActionSheet = (onHidden = null, { immediate = false } = {}) => {
	const overlay = getOverlay();
	if (!overlay) return;

	const sheet = overlay.querySelector(".action-sheet");
	if (!sheet) return;
	cleanupDismissHandlers?.();
	cleanupDismissHandlers = null;
	if (!immediate) {
		sheet.style.removeProperty("animation");
		sheet.style.removeProperty("transform");
		sheet.style.removeProperty("transition");
		sheet.classList.add("action-sheet--out");
	}
	isOpen = false;
	clearTimeout(closeTimer);

	closeTimer = setTimeout(() => {
		overlay.classList.remove("overlay--visible", "overlay--bottom");
		overlay.innerHTML = "";
		onHidden?.();
	}, immediate ? 160 : 200);
};

export const showActionSheet = ({
	title = null,
	header = null,
	actions = [],
	closable = true,
}) => {
	const overlay = getOverlay();
	if (!overlay || !actions.length) return;

	if (isOpen) hideActionSheet();
	if (closeTimer) {
		clearTimeout(closeTimer);
		closeTimer = null;
		overlay.innerHTML = "";
	}
	isOpen = true;

	const sheet = document.createElement("div");
	sheet.className = "action-sheet";
	sheet.setAttribute("role", "menu");

	sheet.innerHTML = `
		<div class="action-sheet-handle-area" aria-hidden="true"><span class="action-sheet-handle"></span></div>
		${header ? `
			<div class="action-sheet-header action-sheet-track-header">
				<img class="action-sheet-track-cover" src="${escapeHtml(header.cover || defaultCover)}" alt="" onerror="this.onerror=null;this.src='${defaultCover}'" />
				<div class="action-sheet-track-meta">
					<p class="action-sheet-track-title">${escapeHtml(header.title)}</p>
					<p class="action-sheet-track-subtitle">${escapeHtml(header.subtitle)}</p>
				</div>
			</div>
		` : title ? `<div class="action-sheet-header"><p class="action-sheet-title">${escapeHtml(title)}</p></div>` : ""}
		<div class="action-sheet-list">
			${actions
				.map(
					(a, i) => a.type === "divider"
						? '<div class="action-sheet-divider" role="separator"></div>'
						: `
							<button class="action-sheet-item ${a.danger ? "action-sheet-item--danger" : ""}" data-action-index="${i}" type="button">
								<span class="action-sheet-icon"><i class="bi ${a.icon}"></i></span>
								<span class="action-sheet-label">${escapeHtml(a.label)}</span>
							</button>
						`,
				)
				.join("")}
		</div>
	`;

	sheet.querySelectorAll("[data-action-index]").forEach((btn) => {
		btn.addEventListener("click", () => {
			const action = actions[Number(btn.dataset.actionIndex)];
			// The action sheet and dialogs use the same overlay. Open the next
			// UI only after this sheet has finished clearing it.
			hideActionSheet(() => action?.onClick?.());
		});
	});

	overlay.appendChild(sheet);
	overlay.classList.add("overlay--visible", "overlay--bottom");

	const onBackdropClick = (e) => {
		if (closable && e.target === overlay) hideActionSheet();
	};
	overlay.addEventListener("click", onBackdropClick);

	const onKeyDown = (e) => {
		if (e.key === "Escape" && closable) {
			hideActionSheet();
		}
	};
	document.addEventListener("keydown", onKeyDown);

	const cleanups = [];
	const handleDragStart = (e) => {
		if (!closable || e.button !== 0) return;
		e.preventDefault();
		const target = e.currentTarget;
		const pointerId = e.pointerId;
		let startY = e.clientY;
		let lastY = startY;
		let lastTime = performance.now();
		let distance = 0;
		let velocity = 0;
		sheet.style.animation = "none";
		sheet.style.transition = "none";
		target.setPointerCapture(pointerId);

		const move = (event) => {
			if (event.pointerId !== pointerId) return;
			const now = performance.now();
			distance = Math.max(0, event.clientY - startY);
			velocity = (event.clientY - lastY) / Math.max(1, now - lastTime);
			lastY = event.clientY;
			lastTime = now;
			sheet.style.transform = `translateY(${distance}px)`;
		};
		const end = (event) => {
			if (event.pointerId !== pointerId) return;
			target.removeEventListener("pointermove", move);
			target.removeEventListener("pointerup", end);
			target.removeEventListener("pointercancel", cancel);
			if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
			if (distance > 80 || (distance > 20 && velocity > 0.65)) {
				sheet.style.transition = "transform 160ms cubic-bezier(0.22, 1, 0.36, 1)";
				sheet.style.transform = "translateY(100%)";
				hideActionSheet(null, { immediate: true });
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
		const cancel = (event) => {
			if (event.pointerId !== pointerId) return;
			distance = 0;
			end(event);
		};
		target.addEventListener("pointermove", move);
		target.addEventListener("pointerup", end);
		target.addEventListener("pointercancel", cancel);
	};

	for (const dragTarget of sheet.querySelectorAll(".action-sheet-handle-area, .action-sheet-header")) {
		dragTarget.addEventListener("pointerdown", handleDragStart);
		cleanups.push(() => dragTarget.removeEventListener("pointerdown", handleDragStart));
	}
	cleanupDismissHandlers = () => {
		overlay.removeEventListener("click", onBackdropClick);
		document.removeEventListener("keydown", onKeyDown);
		cleanups.forEach((cleanup) => cleanup());
	};
};

const escapeHtml = (value = "") =>
	String(value)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");

export default showActionSheet;
