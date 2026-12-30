// @zecco/features/upload/upload-events.js
/** biome-ignore-all lint/suspicious/useIterableCallbackReturn: <explanation> */
import { toast } from "@zecco/components/Toast/Toast.js";
import { parseAudioMetadata } from "./upload.helpers.js";
import { uploadManager } from "@zecco/services/upload.manager.js";

export const uploadEvents = (
	root,
	{ state, setState, saveFileData, clearFileData, getFileData, startUpload },
) => {
	if (root.hasAttribute("data-events-bound")) return;
	root.setAttribute("data-events-bound", "true");

	// 1. UNIFIED FILE SELECTION (Handles both desktop and mobile)
	const handleFileSelection = async (file) => {
		if (!file) return;
		const isAudio = file.type.startsWith("audio/") || /\.(mp3|wav|flac|aac|ogg|m4a)$/i.test(file.name);
		if (!isAudio || file.size > 50 * 1024 * 1024) {
			const message = file.size > 50 * 1024 * 1024
				? "Track must be 50MB or smaller."
				: "Please select a valid audio file.";
			toast({ message, type: "error" });
			return;
		}

		toast({
			message: "Analyzing audio file...",
			type: "info",
			duration: 1500,
		});

		try {
			const metadata = await parseAudioMetadata(file);
			// Ensure default visibility is public if not already set
			const current = getFileData();
			saveFileData({ ...metadata, genre: current.genre || "", visibility: current.visibility || "public" });
			setState("form");
		} catch (error) {
			console.error("File processing error:", error);
			toast({ message: "Failed to process the audio file.", type: "error" });
		}
	};

	// 2. UNIFIED CLICK HANDLER
	root.addEventListener("click", (e) => {
		const browseButton = e.target.closest(
			"#upload-browse-btn, #upload-mob-browse-btn",
		);
		const dropzone = e.target.closest(
			".upload-dropzone, .upload-mob-dropzone",
		);

		// Clicking Browse must open the picker even though it is nested in the
		// drop zone. Clicking the drop zone itself remains a shortcut as well.
		if (browseButton) {
			e.preventDefault();
			root
				.querySelector("#upload-file-input, #upload-mob-file-input")
				?.click();
			return;
		}
		if (dropzone && !e.target.closest("button, input, a")) {
			root
				.querySelector("#upload-file-input, #upload-mob-file-input")
				?.click();
		}

		// Visibility Toggle
		const visBtn = e.target.closest(".upload-vis-btn");
		if (visBtn) {
			const container = visBtn.closest(".upload-vis-toggle");
			container.querySelectorAll(".upload-vis-btn").forEach((button) => {
				const selected = button === visBtn;
				button.classList.toggle("active", selected);
				button.setAttribute("aria-pressed", String(selected));
			});

			const visibility = visBtn.dataset.vis; // 'public' or 'private'
			saveFileData({ visibility });
		}

		// Remove File / Cancel Upload
		if (e.target.closest("#upload-cancel-btn, #upload-mob-cancel-btn")) {
			uploadManager.cancel();
			return;
		}
		if (e.target.closest("#upload-file-remove, #upload-mob-file-remove")) {
			if (state === "uploading") {
				uploadManager.cancel();
				toast({ message: "Upload cancelled.", type: "info" });
			}
			clearFileData();
			setState("dropzone");
		}

		// Submit Form
		if (e.target.closest("#upload-submit-btn, #upload-mob-submit-btn")) {
			const data = getFileData();
			if (!data.genre) {
				return toast({
					message: "Please select a genre.",
					type: "warning",
				});
			}
			startUpload();
		}

		// Retry Upload
		if (e.target.closest("#upload-retry-btn, #upload-mob-retry-btn")) {
			startUpload();
		}
		if (e.target.closest("#upload-edit-btn, #upload-mob-edit-btn")) {
			uploadManager.reset();
			setState(getFileData().file ? "form" : "dropzone");
		}

		// Upload Another Track (Success Screen Reset to Dropzone)
		if (e.target.closest("#upload-another-btn, #upload-mob-another-btn")) {
			uploadManager.reset();
			clearFileData();
			setState("dropzone");
		}
	});

	// 3. UNIFIED CHANGE HANDLER
	root.addEventListener("change", (e) => {
		// Files
		if (e.target.matches("#upload-file-input, #upload-mob-file-input")) {
			if (e.target.files?.[0]) handleFileSelection(e.target.files[0]);
			e.target.value = "";
		}
		// Genre
		if (e.target.matches("#upload-genre, #upload-mob-genre")) {
			saveFileData({ genre: e.target.value });
		}
	});

	root.addEventListener("input", (e) => {
		if (e.target.matches("#upload-title, #upload-mob-title")) saveFileData({ title: e.target.value });
		if (e.target.matches("#upload-artist, #upload-mob-artist")) saveFileData({ artist: e.target.value });
	});

	for (const selector of ["#upload-dropzone-area", "#upload-mob-dropzone-area"]) {
		root.addEventListener("dragover", (e) => {
			if (e.target.closest(selector)) { e.preventDefault(); e.target.closest(selector).classList.add("drag-over"); }
		});
		root.addEventListener("dragleave", (e) => e.target.closest(selector)?.classList.remove("drag-over"));
		root.addEventListener("drop", (e) => {
			const area = e.target.closest(selector);
			if (!area) return;
			e.preventDefault();
			area.classList.remove("drag-over");
			handleFileSelection(e.dataTransfer?.files?.[0]);
		});
	}
};
