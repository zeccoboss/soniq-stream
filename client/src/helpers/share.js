import { toast } from "@zecco/components/Toast/Toast.js";
import { buildShareUrl } from "@zecco/utils/share-url.js";

export const sharePlaylist = async ({ uuid, name, visibility }) => {
	if (!uuid) return;
	const url = buildShareUrl("playlist", uuid);
	let shared = false;
	try {
		if (navigator.share) {
			try {
				await navigator.share({
					title: name,
					text: `${name} — playlist on SoniqStream`,
					url,
				});
				shared = true;
			} catch (error) {
				if (error?.name === "AbortError") return;
				await navigator.clipboard.writeText(url);
				toast({ message: "Link copied", type: "success" });
				shared = true;
			}
		} else {
			await navigator.clipboard.writeText(url);
			toast({ message: "Link copied", type: "success" });
			shared = true;
		}
		if (shared && visibility === "private") {
			toast({
				message: "This playlist is private. Only you can open this link.",
				type: "warning",
			});
		}
	} catch {
		toast({ message: "Couldn't share this playlist", type: "error" });
	}
};
