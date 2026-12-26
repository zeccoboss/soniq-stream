import toast from "@zecco/components/Toast/Toast";
import { appConfig } from "@zecco/config/app.config";
import { router } from "@zecco/routes/router";
import { readFromLocalStorage } from "@zecco/services/storage/local-storage";
import { store } from "@zecco/store/index.js";
import axios from "axios";

const apiClient = axios.create({
	baseURL: appConfig.API_BASE_URL,
	timeout: 15000,
	withCredentials: true,
	headers: {
		"Content-Type": "application/json",
	},
});

// ========================================================
// Request Interceptor
// ========================================================
apiClient.interceptors.request.use(
	(config) => {
		const token = readFromLocalStorage("token");
		if (token) {
			config.headers.Authorization = `Bearer ${token}`;
		}
		return config;
	},
	(error) => Promise.reject(error),
);

// ========================================================
// Token refresh (one at a time, across all tabs)
// ========================================================
let refreshPromise = null;

// The Web Lock makes other tabs wait. Once they get the lock they notice the
// token already changed and just reuse it instead of refreshing again.
const refreshAccessToken = (staleToken) => {
	if (refreshPromise) return refreshPromise;

	const run = async () => {
		const current = readFromLocalStorage("token");
		if (current && current !== staleToken) return current; // another tab already refreshed

		const res = await axios.get(`${appConfig.API_BASE_URL}/auth/refresh`, {
			withCredentials: true,
		});
		const token = res?.data?.accessToken;
		if (!token) throw new Error("Missing access token from refresh response");
		store.auth.token = token;
		return token;
	};

	const locked = navigator.locks
		? navigator.locks.request("soniq-refresh", run)
		: run();

	refreshPromise = locked.finally(() => {
		refreshPromise = null;
	});
	return refreshPromise;
};

let sessionEnding = false;
const recordLogout = (reason, status, code, url) => {
	const logout = {
		at: new Date().toISOString(),
		reason,
		status: status ?? null,
		code: code ?? null,
		url: url ?? null,
	};
	try {
		localStorage.setItem("lastLogout", JSON.stringify(logout));
	} catch (e) {
		console.warn("[Session] could not save logout trace:", e?.message);
	}
	console.warn("[Session] sign-out:", logout);
};

const endSession = (code, error) => {
	if (sessionEnding) return; // many requests can fail at once, so only handle the first
	sessionEnding = true;
	recordLogout(
		code,
		error?.response?.status,
		error?.response?.data?.code,
		error?.config?.url,
	);

	const message =
		code === "ACCOUNT_SUSPENDED"
			? "Your account has been suspended."
			: "This account no longer exists.";

	store.clearAll(); // wipes token, user, player state, so polling stops too
	router.replace("/auth/login");
	try {
		toast({ message, type: "error", duration: 5000 });
	} catch (e) {
		console.warn("[Session] could not show toast:", e?.message);
	}

	setTimeout(() => (sessionEnding = false), 3000);
};

// ========================================================
// Response Interceptor
// ========================================================
apiClient.interceptors.response.use(
	(response) => response,
	async (error) => {
		const code = error.response?.data?.code;
		if (code === "ACCOUNT_DELETED" || code === "ACCOUNT_SUSPENDED") {
			endSession(code, error);
			return Promise.reject(error);
		}

		const originalRequest = error.config;
		if (!originalRequest) return Promise.reject(error);

		const isUnauthorized = error.response?.status === 401;
		const isTokenExpired = error.response?.data?.code === "TOKEN_EXPIRED";
		const isAuthMissingOrInvalid =
			error.response?.data?.code === "UNAUTHENTICATED";
		const isRefreshRequest = originalRequest.url?.includes("/auth/refresh");
		const isLoginRequest = originalRequest.url?.includes("/auth/login");
		const isIncorrectDeletePassword =
			originalRequest.method?.toLowerCase() === "delete" &&
			error.response?.data?.message === "Incorrect password";
		const shouldTryRefresh =
			isUnauthorized &&
			!isIncorrectDeletePassword &&
			(isTokenExpired ||
				isAuthMissingOrInvalid ||
				!error.response?.data?.code);

		if (
			shouldTryRefresh &&
			!originalRequest._retry &&
			!isRefreshRequest &&
			!isLoginRequest
		) {
			originalRequest._retry = true;
			const staleToken = String(
				originalRequest.headers?.Authorization ?? "",
			).replace(/^Bearer\s+/i, "");

			try {
				const newToken = await refreshAccessToken(staleToken);
				originalRequest.headers.Authorization = `Bearer ${newToken}`;
				return apiClient(originalRequest);
			} catch (refreshError) {
				const status = refreshError?.response?.status;

				// Only a definite "your session is dead" answer logs the user out.
				// Network errors, timeouts and 5xx must NOT, or a slow server kills the session.
				if (status === 401 || status === 403) {
					const current = readFromLocalStorage("token");
					if (current && current !== staleToken) {
						// another tab refreshed while we were failing, so use its token
						originalRequest.headers.Authorization = `Bearer ${current}`;
						return apiClient(originalRequest);
					}
					recordLogout(
						"REFRESH_FAILED",
						status,
						refreshError?.response?.data?.code,
						originalRequest.url,
					);
					store.auth.clear();
					router.replace("/auth/login");
				}
				return Promise.reject(refreshError);
			}
		}

		return Promise.reject(error);
	},
);

export default apiClient;
