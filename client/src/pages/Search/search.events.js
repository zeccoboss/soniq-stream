import { searchService } from "@zecco/services/api/search.service.js";
import meService from "@zecco/services/api/me.service.js";
import { escapeHtml } from "@zecco/pages/Library/library.helpers.js";

let suggestionController;
let suggestionTimer;

export const requestSuggestions = (query, onSuggestions) => {
	clearTimeout(suggestionTimer);
	suggestionController?.abort();
	if (query.trim().length < 2) return onSuggestions([]);
	suggestionTimer = setTimeout(async () => {
		suggestionController = new AbortController();
		try {
			const response = await searchService.suggestions(query.trim(), { signal: suggestionController.signal });
			onSuggestions(response?.data ?? []);
		} catch (error) {
			if (error?.name !== "AbortError" && error?.code !== "ERR_CANCELED") onSuggestions([]);
		}
	}, 250);
};

export const loadRecentSearches = async (container) => {
	try {
		const response = await meService.getSearches();
		const list = response?.data ?? response ?? [];
		container.innerHTML = (Array.isArray(list) ? list : []).map((item) => {
			const term = typeof item === "string" ? item : item.searchTerm ?? item.text ?? "";
			return `<button class="srch-recent-item" data-recent-query="${escapeHtml(term)}"><i class="bi bi-clock-history" aria-hidden="true"></i>${escapeHtml(term)}</button>`;
		}).join("");
		const section = container.closest(".srch-recent");
		if (section) section.hidden = container.childElementCount === 0;
	} catch {
		container.replaceChildren();
		const section = container.closest(".srch-recent");
		if (section) section.hidden = true;
	}
};

export const saveRecentSearch = (searchTerm) => meService.saveSearch(searchTerm);
export const clearRecentSearches = async (container) => {
	await meService.clearSearches();
	container.replaceChildren();
	const section = container.closest(".srch-recent");
	if (section) section.hidden = true;
};

const filterSearchResults = (filter) => {
	const chips = document.querySelectorAll(".srch-chip");
	chips.forEach((chip) => chip.classList.toggle("active", chip.dataset.filter === filter));
};

export { filterSearchResults };
