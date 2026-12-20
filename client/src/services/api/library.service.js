import { BaseService } from "./base.service";
import { ENDPOINTS } from "./endpoints";

class LibraryService extends BaseService {
	getSummary(signal) {
		return this.get(ENDPOINTS.ME.LIBRARY_SECTION("summary"), { signal });
	}

	getDashboard(signal) {
		return this.get(ENDPOINTS.ME.LIBRARY_DASHBOARD, { signal });
	}

	getSection(endpoint, params, signal) {
		return this.get(ENDPOINTS.ME.LIBRARY_SECTION(endpoint), {
			params,
			signal,
		});
	}

	recordPlay(trackUuid) {
		return this.post(ENDPOINTS.ME.LIBRARY_SECTION("recent"), { trackUuid });
	}
}

export const libraryService = new LibraryService();
