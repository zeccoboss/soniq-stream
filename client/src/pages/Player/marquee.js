import "./marquee.css";

/**
 * Marquee — long text scrolls instead of wrapping.
 *
 * Behaviour: rest → glide to the end → rest → glide back → repeat.
 * Text that fits stays completely still. It re-measures when the text
 * changes or the element is resized (window resize, sidebar toggle, queue
 * docking) and respects prefers-reduced-motion (ellipsis instead).
 *
 * Three ways to use it:
 *
 *   createMarquee(el)        full control: marquee.set("new text")
 *   attachMarquee(el)        same thing; the element can keep doing
 *                            `el.textContent = "..."` and the marquee
 *                            re-adopts the new text by itself
 *   autoMarquee(selector)    attaches to every matching element, now and
 *                            whenever one is added later. One line in your
 *                            app entry covers a component you don't want to
 *                            touch (e.g. the mobile mini player).
 */

const SPEED_PX_PER_S = 45; // how fast the text glides
const HOLD_MS = 1800; // pause at each end
const END_GAP_PX = 12; // breathing room after the last letter

export const createMarquee = (
	el,
	{ speed = SPEED_PX_PER_S, hold = HOLD_MS } = {},
) => {
	const inner = document.createElement("span");
	inner.className = "marquee-inner";
	const initialText = el.textContent;
	el.classList.add("marquee");
	inner.textContent = initialText;
	el.title = initialText;
	el.replaceChildren(inner);

	const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
	let animation = null;
	let frame = 0;

	const stop = () => {
		animation?.cancel();
		animation = null;
		el.classList.remove("is-overflowing", "is-truncated");
	};

	const measure = () => {
		stop();

		const available = el.clientWidth;
		// Hidden (display:none or not attached yet). The ResizeObserver
		// runs this again as soon as it gets a real width.
		if (!available) return;

		const overflow = Math.ceil(inner.scrollWidth - available);
		if (overflow <= 1) return; // fits: stay still

		if (reduceMotion.matches) {
			el.classList.add("is-truncated");
			return;
		}

		el.classList.add("is-overflowing");

		const distance = overflow + END_GAP_PX;
		const glideMs = (distance / speed) * 1000;
		const total = hold * 2 + glideMs * 2;
		const end = `translateX(${-distance}px)`;

		animation = inner.animate(
			[
				{ transform: "translateX(0)", offset: 0 },
				{ transform: "translateX(0)", offset: hold / total },
				{ transform: end, offset: (hold + glideMs) / total },
				{ transform: end, offset: (hold * 2 + glideMs) / total },
				{ transform: "translateX(0)", offset: 1 },
			],
			{ duration: total, iterations: Infinity, easing: "linear" },
		);
	};

	const schedule = () => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(measure);
	};

	// Someone wrote `el.textContent = "..."` and wiped our inner span:
	// take the new text and wrap it again.
	const adopt = () => {
		if (el.childNodes.length === 1 && el.firstChild === inner) return;
		const text = el.textContent;
		inner.textContent = text;
		el.title = text;
		el.replaceChildren(inner);
		schedule();
	};

	const resizeObserver = new ResizeObserver(schedule);
	resizeObserver.observe(el);
	const mutationObserver = new MutationObserver(adopt);
	mutationObserver.observe(el, { childList: true });
	reduceMotion.addEventListener?.("change", schedule);
	// web fonts change text width after first paint
	document.fonts?.ready?.then(schedule);
	schedule();

	return {
		set(text) {
			const next = text ?? "";
			adopt();
			if (inner.textContent === next) return;
			inner.textContent = next;
			el.title = next; // full text on hover
			schedule();
		},
		destroy() {
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			mutationObserver.disconnect();
			reduceMotion.removeEventListener?.("change", schedule);
			stop();
		},
	};
};

export const attachMarquee = createMarquee;

// Attach to every element matching `selector`, now and in the future.
export const autoMarquee = (selector, root = document.body) => {
	const instances = new Map();

	const attach = (el) => {
		if (!instances.has(el)) instances.set(el, createMarquee(el));
	};

	const scan = (node) => {
		if (node.nodeType !== 1) return;
		if (node.matches(selector)) attach(node);
		node.querySelectorAll?.(selector).forEach(attach);
	};

	const release = (node) => {
		if (node.nodeType !== 1) return;
		for (const [el, instance] of instances) {
			if (el === node || node.contains(el)) {
				instance.destroy();
				instances.delete(el);
			}
		}
	};

	scan(root);

	const observer = new MutationObserver((mutations) => {
		for (const m of mutations) {
			m.removedNodes.forEach(release);
			m.addedNodes.forEach(scan);
		}
	});
	observer.observe(root, { childList: true, subtree: true });

	return () => {
		observer.disconnect();
		instances.forEach((i) => i.destroy());
		instances.clear();
	};
};
