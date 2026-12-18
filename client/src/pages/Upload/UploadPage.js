// @zecco/features/upload/UploadPage.js
import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { UploadDesktop } from "./UploadDesktop.js";
import { UploadMobile } from "./UploadMobile.js";
import { uploadEvents } from "@zecco/pages/Upload/upload.events.js";
import { store } from "@zecco/store/index.js";
import { trackService } from "@zecco/services/api/track.service.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import {
	removeFromSessionStorage,
	readFromSessionStorage,
	writeToSessionStorage,
} from "@zecco/services/storage/session-storage.js";

export const UploadPage = async (ctx) => {
	const root = document.createElement("section");
	root.className = "upload-page";

	let state = "skeleton";
	let isMounted = true;
	let isUploading = false;
	let controller = null;

	// Data Persistence
	let fileData = (() => {
		try {
			const data = readFromSessionStorage("upload_draft") ?? {};
			return { visibility: "public", ...data };
		} catch {
			return { visibility: "public" };
		}
	})();

	const saveFileData = (updates) => {
		fileData = { ...fileData, ...updates };
		try {
			const { file, cover, ...draft } = fileData;
			writeToSessionStorage("upload_draft", draft);
		} catch {}
	};

	const clearFileData = () => {
		fileData = {};
		removeFromSessionStorage("upload_draft");
	};

	const setState = async (newState, data = {}) => {
		if (Object.keys(data).length > 0) saveFileData(data);
		state = newState;
		await render();
	};

	const render = async () => {
		if (!isMounted) return;

		const isMobile = mobileScreen.matches;
		const UI = isMobile ? UploadMobile : UploadDesktop;

		const view = await UI({ state, ctx, data: fileData });
		root.replaceChildren(view);

		uploadEvents(root, {
			state,
			setState,
			saveFileData,
			clearFileData,
			getFileData: () => fileData,
			startUpload,
		});
	};

	// ── LIVE BACKEND STREAMING METHOD ─────────────────────────
	const startUpload = async () => {
		if (isUploading) return;
		if (!fileData.file) {
			return toast({ message: "No track file selected.", type: "error" });
		}
		if (!fileData.genre?.trim()) {
			return toast({ message: "Please select a genre.", type: "warning" });
		}
		if (!["public", "private"].includes(fileData.visibility || "public")) {
			return toast({ message: "Choose whether this track is public or private.", type: "warning" });
		}

		isUploading = true;
		try {
			state = "uploading";
			controller = new AbortController();
			await render();

			// Prepare Multi-part form stream payload
			const formData = new FormData();
			formData.append("track", fileData.file); // Matches backend structure (e.g. upload.single("track"))
			formData.append("genre", fileData.genre);
			formData.append("visibility", fileData.visibility || "public");
			if (fileData.title?.trim()) formData.append("title", fileData.title.trim());
			if (fileData.artist?.trim()) formData.append("artist", fileData.artist.trim());

			// Call your network service instance
			const result = await trackService.uploadTrack(formData, {
				signal: controller.signal,
				timeout: 0,
				onUploadProgress: (progressEvent) => {
					if (!isMounted) return;
					if (!progressEvent.total) return;
					const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);

					// Dynamically stream completion values to template percentage slots
					const pctLabel = root.querySelector(
						"#upload-pct, #upload-mob-pct",
					);
					if (pctLabel) pctLabel.textContent = `${percent}%`;

					// Smoothly increment template progress CSS node bars
					const pctFill = root.querySelector(
						"#upload-progress-fill, #upload-mob-progress-fill",
					);
					if (pctFill) pctFill.style.width = `${percent}%`;
				},
			});
			if (!result?.success) {
				throw new Error(result?.message || "The server did not confirm the upload.");
			}

			if (!isMounted) return;

			clearFileData();
			state = "completed";
			await render();
			toast({ message: "Track published successfully!", type: "success" });
		} catch (err) {
			if (err?.name === "AbortError" || err?.code === "ERR_CANCELED" || !isMounted) return;

			// If the user is unauthenticated or forbidden, boot them to auth state
			if (err?.status === 401 || err?.status === 403) {
				toast({
					message: "Session expired. Please log in again.",
					type: "error",
				});
				state = "auth";
				await render();
				return;
			}

			// Standard file errors...
			console.error("[Upload Layer Error]:", err);
			fileData = { ...fileData, errorMessage: err?.message || "Something went wrong while uploading your track. Please try again." };
			state = "error";
			await render();
		} finally {
			isUploading = false;
			controller = null;
		}
	};

	// Initial load logic
	const loadData = async () => {
		try {
			state = "skeleton";
			await render();

			const isLoggedIn = store?.auth.isLoggedIn ?? false;

			if (!isLoggedIn) {
				state = "auth";
			} else if (fileData.file) {
				state = "form";
			} else {
				if (fileData.fileName) clearFileData();
				state = "dropzone";
			}
			await render();
		} catch (err) {
			if (isMounted) {
				state = "error";
				await render();
			}
		}
	};

	loadData();

	root.__onUnmount = () => {
		isMounted = false;
		controller?.abort();
	};

	return root;
};
