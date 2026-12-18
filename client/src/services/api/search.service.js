import { BaseService } from "./base.service.js";
import { ENDPOINTS } from "./endpoints.js";

class SearchService extends BaseService {
	search({ q, filter = "all", signal } = {}) {
		return this.get(ENDPOINTS.SEARCH.ALL, { params: { q, filter }, signal });
	}

	suggestions(q, { signal } = {}) {
		return this.get(ENDPOINTS.SEARCH.SUGGESTIONS, { params: { q }, signal });
	}
}

export const searchService = new SearchService();
