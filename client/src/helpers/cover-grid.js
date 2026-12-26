import "./cover-grid.css";

export const buildCoverGridHTML = (urls = []) => {
	const covers = Array.isArray(urls)
		? urls
				.filter((url) => typeof url === "string" && url)
					.slice(0, 4)
		: [];
	if (!covers.length) {
		return '<div class="cover-grid cover-grid--0"><i class="bi bi-music-note-list"></i></div>';
	}
	return `<div class="cover-grid cover-grid--${covers.length}">${covers
		.map((url) => `<img src="${url}" alt="" onerror="this.style.display='none'" />`)
		.join("")}</div>`;
};
