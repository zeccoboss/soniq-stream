import { getOverlay } from "@zecco/layouts/Overlay/Overlay.js";
import { GENRES } from "@zecco/constant/genres.js";
import { store } from "@zecco/store/index.js";
import meService from "@zecco/services/api/me.service.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import "./GenrePickerModal.css";

export const showGenrePickerModal = async ({ onSaved } = {}) => {
	const overlay = getOverlay();
	if (!overlay) return;
	const selected = new Set(
		(Array.isArray(store.auth.user?.genres) ? store.auth.user.genres : []).slice(0, 5),
	);
	const modal = document.createElement("section");
	modal.className = "genre-picker";
	modal.setAttribute("role", "dialog");
	modal.setAttribute("aria-modal", "true");
	modal.setAttribute("aria-labelledby", "genre-picker-title");
	modal.innerHTML = `
		<button class="genre-picker-close" type="button" aria-label="Close genre picker"><i class="bi bi-x-lg"></i></button>
		<header class="genre-picker-head">
			<h2 id="genre-picker-title">Pick your genres</h2>
			<p>Choose up to 5 so we can tune For You</p>
		</header>
		<div class="genre-picker-chips" aria-label="Genres">
			${GENRES.map((genre) => `<button type="button" class="home-chip genre-picker-chip" data-genre="${genre}">${genre}</button>`).join("")}
		</div>
		<div class="genre-picker-footer">
			<span class="genre-picker-count" aria-live="polite"></span>
			<button type="button" class="genre-picker-save" disabled>Save</button>
		</div>`;
	overlay.replaceChildren(modal);
	overlay.classList.remove("overlay--hidden");
	overlay.classList.add("overlay--visible");
	const count = modal.querySelector(".genre-picker-count");
	const save = modal.querySelector(".genre-picker-save");
	const paint = () => {
		count.textContent = `${selected.size}/5`;
		count.classList.toggle("is-full", selected.size === 5);
		save.disabled = selected.size === 0;
		modal.querySelectorAll(".genre-picker-chip").forEach((chip) => {
			const isSelected = selected.has(chip.dataset.genre);
			chip.classList.toggle("active", isSelected);
			chip.disabled = !isSelected && selected.size >= 5;
		});
	};
	const onBackdropClick = (event) => {
		if (event.target === overlay) close();
	};
	const close = () => {
		overlay.removeEventListener("click", onBackdropClick);
		overlay.classList.remove("overlay--visible");
		overlay.classList.add("overlay--hidden");
		overlay.replaceChildren();
	};
	paint();
	modal.addEventListener("click", (event) => {
		const chip = event.target.closest(".genre-picker-chip");
		if (chip) {
			if (selected.has(chip.dataset.genre)) selected.delete(chip.dataset.genre);
			else if (selected.size < 5) selected.add(chip.dataset.genre);
			paint();
		}
		if (event.target.closest(".genre-picker-close")) close();
	});
	overlay.addEventListener("click", onBackdropClick);
	save.addEventListener("click", async () => {
		if (!selected.size || save.disabled) return;
		save.disabled = true;
		save.textContent = "Saving…";
		try {
			const genres = [...selected];
			await meService.updateProfile({ genres });
			store.auth.updateUser({ genres });
			toast({ message: "Taste saved", type: "success" });
			close();
			try {
				await onSaved?.();
			} catch {
				toast({ message: "Taste saved, but recommendations couldn't refresh", type: "error" });
			}
		} catch (error) {
			toast({ message: error?.message || "Couldn't save your taste", type: "error" });
			save.textContent = "Save";
			paint();
		}
	});
};
