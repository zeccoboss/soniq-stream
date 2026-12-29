import { getOverlay } from "@zecco/layouts/Overlay/Overlay";
import { toast } from "@zecco/components/Toast/Toast.js";
import "@zecco/components/Modal/Modal.styles.css";
import "@zecco/components/PlaylistModal/PlaylistModal.styles.css";
import "./PlaylistEditModal.css";

let isOpen = false;

export const hidePlaylistEditModal = () => {
	const overlay = getOverlay();
	if (!overlay) return;
	const modal = overlay.querySelector(".playlist-edit-modal");
	if (modal) modal.classList.add("modal--out");
	setTimeout(() => {
		overlay.classList.remove("overlay--visible");
		overlay.innerHTML = "";
		isOpen = false;
	}, 220);
};

export const showPlaylistEditModal = ({ playlist, onSave, onDelete }) => {
	const overlay = getOverlay();
	if (!overlay || !playlist || typeof onSave !== "function") return;

	if (isOpen) hidePlaylistEditModal();
	isOpen = true;

	const modal = document.createElement("div");
	modal.className = "modal playlist-modal playlist-edit-modal";
	modal.setAttribute("role", "dialog");
	modal.setAttribute("aria-modal", "true");
	modal.innerHTML = `
		<div class="modal-icon-wrap modal-icon-wrap--default">
			<i class="bi bi-collection-play"></i>
		</div>
		<div class="modal-body">
			<h3 class="modal-title">Edit Playlist</h3>
			<div class="playlist-modal-field">
				<input type="text" class="playlist-modal-input" data-playlist-name
					placeholder="Playlist name" maxlength="60" required />
				<span class="playlist-modal-error hidden" data-playlist-edit-error></span>
			</div>
			<div class="playlist-modal-field">
				<textarea class="playlist-modal-textarea" data-playlist-description
					placeholder="Description (optional)" maxlength="200" rows="2"></textarea>
			</div>
			<div class="playlist-modal-vis-toggle">
				<button class="playlist-modal-vis-btn" data-vis="public" type="button">
					<i class="bi bi-globe2"></i> Public
				</button>
				<button class="playlist-modal-vis-btn" data-vis="private" type="button">
					<i class="bi bi-lock-fill"></i> Private
				</button>
			</div>
			<div class="playlist-edit-delete-confirm" data-delete-confirmation hidden>
				<p>Delete this playlist permanently? This cannot be undone.</p>
				<div class="playlist-edit-delete-actions">
					<button class="modal-btn-cancel" data-delete-cancel type="button">Keep playlist</button>
					<button class="modal-btn-confirm modal-btn-confirm--danger" data-delete-confirm type="button">Delete permanently</button>
				</div>
			</div>
		</div>
		<div class="modal-actions">
			<button class="modal-btn-cancel" data-edit-cancel type="button">Cancel</button>
			<button class="playlist-edit-delete-btn" data-delete-start type="button">Delete playlist</button>
			<button class="modal-btn-confirm modal-btn-confirm--default" data-edit-save type="button">Save changes</button>
		</div>
	`;

	const nameInput = modal.querySelector("[data-playlist-name]");
	const descriptionInput = modal.querySelector("[data-playlist-description]");
	const errorEl = modal.querySelector("[data-playlist-edit-error]");
	const saveButton = modal.querySelector("[data-edit-save]");
	const deleteButton = modal.querySelector("[data-delete-confirm]");
	const confirmation = modal.querySelector("[data-delete-confirmation]");
	let visibility = playlist.visibility === "private" ? "private" : "public";

	nameInput.value = playlist.name ?? "";
	descriptionInput.value = playlist.description ?? "";
	modal.querySelectorAll("[data-vis]").forEach((button) => {
		button.classList.toggle("active", button.dataset.vis === visibility);
		button.addEventListener("click", () => {
			visibility = button.dataset.vis;
			modal.querySelectorAll("[data-vis]").forEach((item) => {
				item.classList.toggle("active", item === button);
			});
		});
	});

	const setBusy = (busy) => {
		modal.querySelectorAll("button, input, textarea").forEach((element) => {
			element.disabled = busy;
		});
	};
	const showRequestError = (error, fallback) => {
		toast({ message: error?.message || fallback, type: "error" });
	};

	modal.querySelector("[data-edit-cancel]").addEventListener("click", hidePlaylistEditModal);
	modal.querySelector("[data-delete-start]").addEventListener("click", () => {
		confirmation.hidden = false;
		modal.querySelector("[data-delete-start]").hidden = true;
	});
	modal.querySelector("[data-delete-cancel]").addEventListener("click", () => {
		confirmation.hidden = true;
		modal.querySelector("[data-delete-start]").hidden = false;
	});

	saveButton.addEventListener("click", async () => {
		const name = nameInput.value.trim();
		if (!name) {
			errorEl.textContent = "Give your playlist a name.";
			errorEl.classList.remove("hidden");
			nameInput.focus();
			return;
		}

		errorEl.classList.add("hidden");
		setBusy(true);
		try {
			await onSave({
				name,
				description: descriptionInput.value.trim(),
				visibility,
			});
			hidePlaylistEditModal();
		} catch (error) {
			showRequestError(error, "Couldn't update this playlist.");
			setBusy(false);
		}
	});

	deleteButton.addEventListener("click", async () => {
		if (typeof onDelete !== "function") return;
		setBusy(true);
		try {
			await onDelete();
			hidePlaylistEditModal();
		} catch (error) {
			showRequestError(error, "Couldn't delete this playlist.");
			setBusy(false);
		}
	});

	overlay.appendChild(modal);
	overlay.classList.add("overlay--visible");
	overlay.addEventListener(
		"click",
		(event) => {
			if (event.target === overlay) hidePlaylistEditModal();
		},
		{ once: true },
	);
	requestAnimationFrame(() => nameInput.focus());
};
