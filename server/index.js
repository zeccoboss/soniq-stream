require("dotenv").config();
const express = require("express");
const path = require("node:path");
const cors = require("cors");
const { corsOptions } = require("./src/config/cors-options.config");
const { logger } = require("./src/middlewares/event-handler.middleware");
const { errorLogger } = require("./src/middlewares/error-handler.middleware");
const { initAdmin } = require("./src/core/init-admin.core");
const cookieParser = require("cookie-parser");
const { credentials } = require("./src/middlewares/credentials.middleware");
const { connectDB } = require("./src/config/db.config");
const mongoose = require("mongoose");
const appConfig = require("./src/config/app.config");
const { seedTracks } = require("./src/services/seed.service");
const { ensureBuckets } = require("./src/services/s3.service");

connectDB(); // Connect to mongodb
const app = express(); // Create App

// ==========================================
// VERCEL DEPLOYMENT FIX: Trust the reverse proxy
// ==========================================
app.set("trust proxy", 1);

const PORT = appConfig.port; // Get PORT

app.use(credentials); // Handle options credentials check - before CORS! and fetch cookies credentials requirement
app.use(cors(corsOptions)); // CORS
app.use(logger); // Logs all Events

// Middle wares
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use(cookieParser());

// Server html page
app.use("/", require("./src/routes/root.route"));
app.use("/s", require("./src/routes/share.route")); // link previews (/s/t/:uuid, /s/p/:uuid)

// API routes
const apiRouter = express.Router();

// Health check
apiRouter.use("/health", require("./src/routes/health.route"));

// API routes - Note: Routes that require authentication should use the verifyJWT middleware
apiRouter.use("/auth", require("./src/routes/api/auth.route")); // Authentication routes (Registration, Login, Logout, Token Refresh)
// Note: express-rate-limit will likely be inside your auth.route file, which is perfectly fine as long as trust proxy is set here at the root level!

apiRouter.use("/oauth", require("./src/routes/api/oauth.route")); // OAuth routes (Google, GitHub, etc.)
apiRouter.use("/users", require("./src/routes/api/users.route")); // Admin user management
apiRouter.use("/me", require("./src/routes/api/me.route")); // Current user context routes (Profile, Settings, etc.)
apiRouter.use("/images", require("./src/routes/api/images.route")); // Image upload routes (avatar, banner, etc.)
apiRouter.use("/tracks", require("./src/routes/api/tracks.route")); // Music routes (Upload, Stream, Edit, Delete)
apiRouter.use("/feeds", require("./src/routes/api/feeds.route")); // Feeds routes (Discover, Explore, For You, etc.)
apiRouter.use("/admin", require("./src/routes/api/admin.route")); // Admin routes (Protected by Admin role middleware)
apiRouter.use("/search", require("./src/routes/api/search.route")); // Search routes
apiRouter.use("/playlists", require("./src/routes/api/playlist.route")); // Playlist routes (Create, Edit, Delete, Add/Remove Tracks)
apiRouter.use("/reports", require("./src/routes/api/reports.route")); // Report routes (Submit, View, Resolve)
apiRouter.use("/social", require("./src/routes/api/social.route")); // Social routes (Follow, Unfollow, etc.)

// Notifications routes (Create, Read, Mark as Read, Unread Count)
apiRouter.use(
	"/notifications",
	require("./src/routes/api/notifications.route"),
);

// Mount API routes with the configured API version
app.use(appConfig.apiPrefix, apiRouter);

// Catch-all for undefined routes (404)
app.use((req, res) => {
	res.status(404).json({
		success: false,
		message: "Route not found",
		path: req.originalUrl,
	});
});

// Logs all errors
app.use(errorLogger);

// Start server after successful DB connection
mongoose.connection.once("open", async () => {
	try {
		await ensureBuckets();

		// Create admin on server start
		initAdmin();

		app.listen(PORT, () => {
			console.log(`🔥 Server running on "http://localhost:${PORT}"`);
		});
	} catch (err) {
		console.error("[Startup] Initialization failed:", err);
		process.exit(1);
	}
});
