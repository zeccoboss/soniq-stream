const router = require("express").Router();
const meController = require("../../controllers/users/me.controller");
const verifyJWT = require("../../middlewares/verify-jwt.middleware");
const { validate } = require("../../middlewares/validate.middleware");
const { updateSettingsSchema } = require("../../validators/user.validator");
const {
	validatePlayerState,
	validateSyncSearches,
} = require("../../validators/me.validator");
const libraryController = require("../../controllers/users/library.controller");

// Apply Auth to all /me routes
router.use(verifyJWT);

router.get("/", meController.getMe); // Standard profile fetch
router.get("/settings", meController.getSettings); // Get or create user settings

// Update user settings (theme, notifications, etc.)
router.patch(
	"/settings",
	validate(updateSettingsSchema),
	meController.updateSettings,
);
router.get("/library", meController.getMyLibrary); // Fetch user music library (liked tracks, playlists, upload)
router.get("/library/summary", libraryController.getSummary);
router.get("/library/liked", libraryController.getLiked);
router.get("/library/uploads", libraryController.getUploads);
router.get("/library/playlists", libraryController.getPlaylists);
router.get("/library/following", libraryController.getFollowing);
router.get("/library/recent", libraryController.getRecent);
router.post("/library/recent", libraryController.recordPlay);
router.get("/library/dashboard", libraryController.getDashboard);

router.post("/searches", meController.syncSearches); // Sync recent searches from client to server
router.patch("/player", validatePlayerState, meController.savePlayerState); // Update the state (called on pause or heartbeat)
router.get("/player", meController.getPlayerState); // Retrieve the last played track and progress

// Get the user's liked tracks list
router.get("/library/likes", meController.fetchLikes);

router.post("/recent-searches", meController.addRecentSearch);
router.post("/searches/sync", validateSyncSearches, meController.syncSearches);
router.get("/searches", meController.getSearches);
router.delete("/searches", meController.clearSearches);

module.exports = router;
