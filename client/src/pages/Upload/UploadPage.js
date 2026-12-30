// @zecco/features/upload/UploadPage.js
import { mobileScreen } from "@zecco/core/screen-break-points.js";
import { UploadDesktop } from "./UploadDesktop.js";
import { UploadMobile } from "./UploadMobile.js";
import { uploadEvents } from "@zecco/pages/Upload/upload.events.js";
import { store } from "@zecco/store/index.js";
import { uploadManager } from "@zecco/services/upload.manager.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import {
	removeFromSessionStorage,
	readFromSessionStorage,
	writeToSessionStorage,
} from "@zecco/services/storage/session-storage.js";

let uploadDraft = null;

store.auth.on("auth_store:auth_changed", (user) => {
	if (!user?.uuid || (uploadDraft && uploadDraft.ownerUuid !== user.uuid))
		uploadDraft = null;
});

export const UploadPage = async (ctx) => {
	const root = document.createElement("section");
	root.className = "upload-page";

	let state = "skeleton";
	let isMounted = true;
	let unsubscribe = () => {};
	const ownerUuid = store?.auth?.user?.uuid ?? null;
	if (!ownerUuid || uploadDraft?.ownerUuid !== ownerUuid) uploadDraft = null;

	// Data Persistence
	let fileData = (() => {
		try {
			const data = readFromSessionStorage("upload_draft") ?? {};
			return { visibility: "public", ...data };
		} catch {
			return { visibility: "public" };
		}
	})();
	if (uploadDraft) fileData = { ...fileData, ...uploadDraft.data };

	const saveFileData = (updates) => {
		fileData = { ...fileData, ...updates };
		if (ownerUuid && store?.auth?.user?.uuid === ownerUuid) {
			uploadDraft = { ownerUuid, data: { ...fileData } };
		} else {
			uploadDraft = null;
		}
		try {
			const { file, cover, ...draft } = fileData;
			writeToSessionStorage("upload_draft", draft);
		} catch {}
	};

	const clearFileData = () => {
		fileData = {};
		uploadDraft = null;
		removeFromSessionStorage("upload_draft");
	};

	const setState = async (newState, data = {}) => {
		if (Object.keys(data).length > 0) saveFileData(data);
		state = newState;
		await render();
	};

	const paintProgress = (pct) => {
		const label = root.querySelector("#upload-pct, #upload-mob-pct");
		const fill = root.querySelector(
			"#upload-progress-fill, #upload-mob-progress-fill",
		);
		if (label) label.textContent = `${pct}%`;
		if (fill) fill.style.width = `${pct}%`;
	};

	const render = async () => {
		if (!isMounted) return;

		const isMobile = mobileScreen.matches;
		const UI = isMobile ? UploadMobile : UploadDesktop;

		const view = await UI({ state, ctx, data: { ...fileData, isOffline: !navigator.onLine } });
		root.replaceChildren(view);
		if (state === "uploading") paintProgress(uploadManager.get().progress);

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
		if (uploadManager.get().status === "uploading") return;
		if (!fileData.file) {
			return toast({ message: "No track file selected.", type: "error" });
		}
		if (!fileData.genre?.trim()) {
			return toast({ message: "Please select a genre.", type: "warning" });
		}
		if (!["public", "private"].includes(fileData.visibility || "public")) {
			return toast({
				message: "Choose whether this track is public or private.",
				type: "warning",
			});
		}

		await uploadManager.start({ file: fileData.file, meta: fileData });
	};

	// Initial load logic
	const loadData = async () => {
		try {
			state = "skeleton";
			await render();

			const isLoggedIn = store?.auth.isLoggedIn ?? false;

			const upload = uploadManager.get();
			if (
				upload.status === "uploading" ||
				upload.status === "completed" ||
				upload.status === "error"
			) {
				fileData = {
					...fileData,
					file: upload.file,
					...upload.meta,
					errorMessage: upload.error,
				};
				if (upload.status === "completed") clearFileData();
				state =
					upload.errorStatus === 401 || upload.errorStatus === 403
						? "auth"
						: upload.status;
			} else if (!isLoggedIn) {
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
	const onConnectionChange = () => {
		if (isMounted && state === "error") render();
	};
	window.addEventListener("online", onConnectionChange);
	window.addEventListener("offline", onConnectionChange);

	unsubscribe = uploadManager.subscribe(async (upload) => {
		if (!isMounted) return;
		const previous = state;

		if (upload.status === "uploading") state = "uploading";
		else if (upload.status === "completed") {
			state = "completed";
			clearFileData();
			if (location.pathname === "/upload") {
				toast({
					message: "Track published successfully!",
					type: "success",
				});
			}
		} else if (upload.status === "error") {
			state =
				upload.errorStatus === 401 || upload.errorStatus === 403
					? "auth"
					: "error";
			fileData = { ...fileData, errorMessage: upload.error };
		} else if (state === "uploading") {
			clearFileData();
			state = "dropzone"; // cancelled
		}

		// screen changed (form -> uploading, uploading -> done/error/cancel): redraw
		if (state !== previous) await render();
		// same screen, new percentage: just move the bar
		if (state === "uploading") paintProgress(upload.progress);
	});

	const initialUpload = uploadManager.get();
	if (initialUpload.status === "uploading") {
		state = "uploading";
		fileData = {
			...fileData,
			file: initialUpload.file,
			...initialUpload.meta,
		};
	}

	root.__onUnmount = () => {
		isMounted = false;
		unsubscribe();
		window.removeEventListener("online", onConnectionChange);
		window.removeEventListener("offline", onConnectionChange);
	};

	return root;
};
