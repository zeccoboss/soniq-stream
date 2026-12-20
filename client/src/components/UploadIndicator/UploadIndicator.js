import "./UploadIndicator.css";
import { uploadManager } from "@zecco/services/upload.manager.js";
import { router } from "@zecco/routes/router.js";
import { toast } from "@zecco/components/Toast/Toast.js";

let mounted = false;
export const mountUploadIndicator = () => {
	if (mounted) return;
	mounted = true;
	const pill = document.createElement("button");
	pill.type = "button";
	pill.className = "upload-indicator";
	pill.innerHTML = '<span class="upload-indicator-label"></span><span class="upload-indicator-track"><span class="upload-indicator-fill"></span></span>';
	document.body.append(pill);
	let path = location.pathname;
	const render = (upload) => {
		const visible = upload.status === "uploading" && path !== "/upload";
		pill.hidden = !visible;
		pill.querySelector(".upload-indicator-label").textContent = `Uploading… ${upload.progress}%`;
		pill.querySelector(".upload-indicator-fill").style.width = `${upload.progress}%`;
	};
	pill.addEventListener("click", () => router.navigate("/upload"));
	window.addEventListener("router:navigate", (event) => { path = event.detail?.path || location.pathname; render(uploadManager.get()); });
	let lastStatus = uploadManager.get().status;
	uploadManager.subscribe((upload) => {
		render(upload);
		if (upload.status === "uploading") window.onbeforeunload = (event) => { event.preventDefault(); event.returnValue = ""; };
		else window.onbeforeunload = null;
		if (upload.status === "completed" && lastStatus !== "completed") {
			window.dispatchEvent(new Event("library:invalidate"));
			if (path !== "/upload") toast({ message: "Track published", type: "success", action: { label: "View", onClick: () => { uploadManager.reset(); router.navigate("/library?section=upload"); } } });
		}
		if (upload.status === "error" && lastStatus !== "error" && path !== "/upload") {
			toast({ message: upload.error, type: "error", action: { label: "Retry", onClick: () => router.navigate("/upload") } });
		}
		lastStatus = upload.status;
	});
	render(uploadManager.get());
};
