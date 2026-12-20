// Lets full-screen overlays own one history entry, so Back closes
// the overlay instead of navigating away from the page.
const stack = [];
let skip = 0;

/** Overlay opened: add a sentinel entry. onPop = teardown (must NOT touch history). */
export const pushOverlay = (onPop) => {
	history.pushState({ overlay: true }, "", location.href);
	stack.push(onPop);
};

/** User closed it (X / swipe / Escape): remove the sentinel too. */
export const closeOverlay = (onPop) => {
	const i = stack.lastIndexOf(onPop);
	if (i === -1) return;
	stack.splice(i, 1);
	skip++;
	history.back();
};

/** Overlay closed because the route changed: forget it, leave history alone. */
export const forgetOverlay = (onPop) => {
	const i = stack.lastIndexOf(onPop);
	if (i !== -1) stack.splice(i, 1);
};

/** Router calls this first on popstate. true = consumed, router must skip. */
export const handleOverlayPop = () => {
	if (skip > 0) {
		skip--;
		return true;
	}
	const onPop = stack.pop();
	if (!onPop) return false;
	onPop();
	return true;
};
