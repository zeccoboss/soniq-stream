// ======================================================
// API ENDPOINTS
// Centralized endpoint registry.
// Paths are relative to the API base (/api/v1).
// Every dynamic segment is a public uuid, never a Mongo _id.
// ======================================================

export const ENDPOINTS = {
	// ==================================================
	// Admin
	// ==================================================
	ADMIN: {
		BASE: "/admin",
		OVERVIEW: "/admin/overview",
		USERS: "/admin/users",
		REPORTS: "/admin/reports",
		TRACKS: "/admin/tracks",
		STATS: "/admin/stats",
		RESOLVE_REPORT: (report_uuid) => `/admin/reports/${report_uuid}`,
		SETTINGS: "/admin/settings", // placeholder: no backend route yet
		DELETE_TRACK: (track_uuid) => `/admin/tracks/${track_uuid}`,
		UPDATE_USER_ROLE: (user_uuid) => `/admin/users/${user_uuid}/role`,
		TOGGLE_USER_STATUS: (user_uuid) => `/admin/users/${user_uuid}/status`,
		VERIFY_USER: (uuid) => `/admin/users/${uuid}/verify`,
	},

	// ==================================================
	// Auth
	// ==================================================
	AUTH: {
		LOGIN: "/auth/login",
		REGISTER: "/auth/register",
		LOGOUT: "/auth/logout",
		REFRESH: "/auth/refresh",
		VERIFY_TOKEN: "/auth/verify",
		FORGOT_PASSWORD: "/auth/forgot-password",
		RESET_PASSWORD: "/auth/reset-password",
		CHANGE_PASSWORD: "/auth/change-password", // me.service hard-codes this string; point it here
		RESEND_VERIFICATION: "/auth/resend-verification",
		VERIFY_REGISTER: (token) => `/auth/verify/register/${token}`,
		VERIFY_RESET: (token) => `/auth/verify/reset/${token}`,
	},

	// ==================================================
	// OAuth
	// ==================================================
	OAUTH: {
		GOOGLE: "/oauth/google",
		FACEBOOK: "/oauth/facebook",
		GITHUB: "/oauth/github",
	},

	// ==================================================
	// Tracks
	// ==================================================
	TRACKS: {
		BASE: "/tracks",
		UPLOAD: "/tracks/upload",
		PLAY_STATE: "/me/player",
		BY_UUID: (track_uuid) => `/tracks/${track_uuid}`, // GET, PATCH, DELETE
		LIKE: (track_uuid) => `/tracks/${track_uuid}/like`, // POST, toggles
		STREAM: (track_uuid) => `/tracks/${track_uuid}/stream`,
		DOWNLOAD: (track_uuid) => `/tracks/${track_uuid}/download`,
		METADATA: (track_uuid) => `/tracks/${track_uuid}/metadata`,
		COMMENT: (track_uuid) => `/tracks/${track_uuid}/comment`,
		SHARE: (track_uuid) => `/tracks/${track_uuid}/share`,

		// No server routes yet. GET /tracks/:uuid would swallow these paths and 404.
		TRENDING: "/tracks/trending",
		NEW_UPLOADS: "/tracks/new-upload",
		TOP_TRACKS: "/tracks/top-tracks",
		POPULAR: "/tracks/popular",
		SEARCH: "/tracks/search",
	},

	// ==================================================
	// Users
	// ==================================================
	USER: {
		BASE: "/users",
		SEARCH: "/users/search",
		UPDATE_ME: "/users/me",
		PROFILE: (user_uuid) => `/users/${user_uuid}`,
		PUBLIC_PROFILE: (identifier) =>
			`/users/profile?identifier=${encodeURIComponent(identifier)}`,

		// No server routes yet
		FEATURED_ARTISTS: "/users/featured-artists",
		RECENT_PLAYS: "/users/recent-plays",
		LIKED_CONTENT: "/users/liked",
		FOR_YOU: "/users/for-you",
	},

	// ==================================================
	// Social
	// ==================================================
	SOCIAL: {
		FOLLOW: (user_uuid) => `/social/${user_uuid}/follow`, // POST
		UNFOLLOW: (user_uuid) => `/social/${user_uuid}/follow`, // DELETE
	},

	// ==================================================
	// Playlists
	// ==================================================
	PLAYLIST: {
		BASE: "/playlists",
		PICKER: "/playlists/picker", // GET ?track=<uuid>
		TOGGLE_ITEM: "/playlists/items/toggle", // POST { playlistUuid, trackUuid, action }
		BY_ID: (playlist_uuid) => `/playlists/${playlist_uuid}`,
		SAVE: (playlist_uuid) => `/playlists/${playlist_uuid}/save`, // PATCH

		// No server routes yet
		TRENDING: "/playlists/trending",
		FEATURED: "/playlists/featured",
	},

	// ==================================================
	// Albums (no server routes yet)
	// ==================================================
	ALBUM: {
		BASE: "/albums",
		BY_ID: (album_uuid) => `/albums/${album_uuid}`,
	},

	// ==================================================
	// Search
	// ==================================================
	SEARCH: {
		ALL: "/search",
		SUGGESTIONS: "/search/suggestions",
	},

	// ==================================================
	// Feeds
	// ==================================================
	FEEDS: {
		DISCOVER: "/feeds/discover",
		EXPLORE: "/feeds/explore",
		FOR_YOU: "/feeds/for-you",
	},

	// ==================================================
	// Me (current user)
	// ==================================================
	ME: {
		BASE: "/me",
		SETTINGS: "/me/settings",
		LIBRARY: "/me/library", // legacy all-in-one fetch, remove when unused
		LIBRARY_SECTION: (name) => `/me/library/${name}`, // summary | liked | uploads | playlists | following | recent
		LIBRARY_DASHBOARD: "/me/library/dashboard",
		SEARCHES: "/me/searches",
		PLAYER: "/me/player",
	},

	// ==================================================
	// Upload
	// ==================================================
	UPLOAD: {
		TRACK: "/tracks/upload",
		IMAGE: "/upload/image", // check against images.route.js: the server mounts /images, not /upload
	},

	// ==================================================
	// Images (avatars, banners)
	// ==================================================
	IMAGES: {
		BASE: "/images", // PATCH multipart { type, image }
		BY_TYPE: (type) => `/images/${type}`, // DELETE
	},

	// ==================================================
	// Notifications
	// ==================================================
	NOTIFICATIONS: {
		BASE: "/notifications",
		UNREAD_COUNT: "/notifications/unread-count",
		MARK_READ: (notification_uuid) =>
			`/notifications/${notification_uuid}/read`,
		MARK_ALL_READ: "/notifications/read-all",
	},
};
