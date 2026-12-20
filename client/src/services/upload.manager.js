import { trackService } from "@zecco/services/api/track.service.js";

const emptyState = () => ({ status: "idle", file: null, meta: { title: "", artist: "", genre: "", visibility: "public" }, progress: 0, error: null, track: null });
let state = emptyState();
let controller = null;
const listeners = new Set();
const copy = () => ({ ...state, meta: { ...state.meta } });
const emit = () => { const snapshot = copy(); listeners.forEach((fn) => fn(snapshot)); };

export const uploadManager = {
	get: copy,
	subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
	async start({ file, meta }) {
		if (state.status === "uploading") return;
		const normalized = { title: meta?.title?.trim() || "", artist: meta?.artist?.trim() || "", genre: meta?.genre || "", visibility: meta?.visibility || "public" };
		state = { ...emptyState(), status: "uploading", file, meta: normalized };
		controller = new AbortController();
		const activeController = controller;
		emit();
		const formData = new FormData();
		formData.append("track", file);
		formData.append("genre", normalized.genre);
		formData.append("visibility", normalized.visibility);
		if (normalized.title) formData.append("title", normalized.title);
		if (normalized.artist) formData.append("artist", normalized.artist);
		try {
			const response = await trackService.uploadTrack(formData, { signal: activeController.signal, timeout: 0, onUploadProgress: (event) => {
				if (state.status !== "uploading" || !event.total) return;
				state = { ...state, progress: Math.round(event.loaded * 100 / event.total) };
				emit();
			} });
			if (activeController !== controller) return;
			if (!response?.success) throw Object.assign(new Error(response?.message || "The server did not confirm the upload."), { response });
			state = { ...state, status: "completed", progress: 100, track: response.data ?? null };
		} catch (error) {
			if (activeController !== controller) return;
			if (error?.name === "AbortError" || error?.name === "CanceledError" || error?.code === "ERR_CANCELED") state = emptyState();
			else {
				const status = error?.status ?? error?.response?.status;
				const message = status === 429 ? "You've reached your daily upload limit." : status === 413 ? "Track must be 50MB or smaller." : status === 401 || status === 403 ? "Session expired. Please log in again." : error?.response?.data?.message || error?.message || "Something went wrong while uploading your track. Please try again.";
				state = { ...state, status: "error", error: message, errorStatus: status };
			}
		} finally {
			if (activeController === controller) controller = null;
			emit();
		}
	},
	cancel() { controller?.abort(); controller = null; state = emptyState(); emit(); },
	reset() { controller?.abort(); controller = null; state = emptyState(); emit(); },
};
