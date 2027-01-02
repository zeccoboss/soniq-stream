const jwt = require("jsonwebtoken");
const crypto = require("node:crypto");
const { v4: uuidV4 } = require("uuid");
const bcrypt = require("bcrypt");
const UserModel = require("../../models/user.model");
const { rolesList } = require("../../config/roles-list.config");
const {
	startSession,
	revokeOtherSessions,
} = require("../../helpers/refresh-session.helper");
const {
	getGoogleAuthUrl,
	exchangeGoogleCode,
	getGoogleProfile,
	getGitHubAuthUrl,
	exchangeGitHubCode,
	getGitHubProfile,
} = require("../../services/oauth.service");
const appConfig = require("../../config/app.config");
const {
	avaterImageHandler,
	bannerImageHandler,
	getImageExtension,
} = require("../../helpers/handle-images.helpers");
const {
	getLocalMediaSize,
	getLocalImageDimensions,
} = require("../../helpers/media.helpers");
const SettingsModel = require("../../models/settings.model");

const oauthStateCookieOptions = {
	httpOnly: true,
	sameSite: "lax",
	secure: process.env.NODE_ENV === "production",
	maxAge: 10 * 60 * 1000,
	path: "/",
};

const beginOAuth = (req, res, getAuthUrl) => {
	const state = crypto.randomBytes(32).toString("hex");
	res.cookie("oauth_state", state, oauthStateCookieOptions);
	res.redirect(getAuthUrl(state));
};

const validateOAuthState = (req, res) => {
	const state = req.query.state;
	const expectedState = req.cookies?.oauth_state;
	res.clearCookie("oauth_state", {
		httpOnly: true,
		sameSite: "lax",
		secure: process.env.NODE_ENV === "production",
		path: "/",
	});
	return Boolean(state && expectedState && state === expectedState);
};

// ── Shared: issue tokens and redirect ─────────────────────────────────────────
const issueTokensAndRedirect = async (user, req, res) => {
	const accessToken = jwt.sign(
		{
			UserInfo: {
				_id: user._id,
				uuid: user.uuid,
				roles: user.roles,
			},
		},
		process.env.ACCESS_TOKEN_SECRET,
		{ expiresIn: appConfig.accessTokenTtl },
	);

	// creates this device's refresh session and sets the cookie
	await startSession(user, req, res);

	res.redirect(
		`${process.env.OAUTH_SUCCESS_REDIRECT}&accessToken=${accessToken}`,
	);
};

// ── Shared: create default images for new user ────────────────────────────────
const createDefaultImages = async (user) => {
	const avatarKey = appConfig.local.userAvatarKey;
	const bannerKey = appConfig.local.bannerKey;

	const [avatarDimensions, bannerDimensions] = await Promise.all([
		getLocalImageDimensions(avatarKey),
		getLocalImageDimensions(bannerKey),
	]);

	if (!avatarDimensions || !bannerDimensions) return;

	const [avatar, banner] = await Promise.all([
		avaterImageHandler({
			user: user._id,
			format: `image/${getImageExtension(avatarKey)}`,
			size: getLocalMediaSize(avatarKey),
			dimensions: avatarDimensions,
			storage: { key: avatarKey, baseUrl: appConfig.base, type: "local" },
		}),
		bannerImageHandler({
			user: user._id,
			format: `image/${getImageExtension(bannerKey)}`,
			size: getLocalMediaSize(bannerKey),
			dimensions: bannerDimensions,
			storage: { key: bannerKey, baseUrl: appConfig.base, type: "local" },
		}),
	]);

	user.avatar = avatar._id;
	user.banner = banner._id;
	await user.save();
};

// ── Shared: find or create user from OAuth profile ────────────────────────────
const findOrCreateUser = async ({ email, fullname, username, provider }) => {
	const normalizedEmail = email.toLowerCase().trim();
	let user = await UserModel.findOne({ email: normalizedEmail });

	if (user) {
		if (!user.verified) {
			user.password = await bcrypt.hash(uuidV4(), 10);
			user.authProviders = [provider];
			user.verified = true;
			user.verificationToken = undefined;
			user.verificationTokenExpiry = undefined;
			await user.save();
			await revokeOtherSessions(user._id);
			return user;
		}

		// Existing user — add provider if not already tracked
		if (!user.authProviders?.includes(provider)) {
			user.authProviders = [...(user.authProviders ?? []), provider];
			await user.save();
		}

		return user;
	}

	// Split OAuth fullname into firstName and lastName
	const nameParts = (fullname ?? "").trim().split(/\s+/).filter(Boolean);

	const firstName = nameParts[0] ?? null;
	const lastName = nameParts.slice(1).join(" ") || null;

	// New OAuth user
	user = await UserModel.create({
		uuid: uuidV4(),
		email: normalizedEmail,
		firstName,
		lastName,
		username: `${username ?? email.split("@")[0]}_${uuidV4().slice(0, 6)}`,
		password: await bcrypt.hash(uuidV4(), 10),
		roles: [rolesList.User],
		verified: true,
		authProviders: [provider],
		termsAccepted: false,
		avatar: null,
		banner: null,
	});

	// Create default settings
	const newSettings = await SettingsModel.create({
		user: user._id,
	});

	user.settings = newSettings._id;
	await user.save();

	// Create default images — don't block OAuth if it fails
	try {
		await createDefaultImages(user);
	} catch (err) {
		console.error("[OAuth] Default image creation failed:", err);
	}

	return user;
};

// ── Google ─────────────────────────────────────────────────────────────────────
const googleRedirect = (req, res) => beginOAuth(req, res, getGoogleAuthUrl);

const googleCallback = async (req, res) => {
	const { code, error } = req.query;
	if (!validateOAuthState(req, res))
		return res.redirect(process.env.OAUTH_FAILURE_REDIRECT);
	if (error || !code) return res.redirect(process.env.OAUTH_FAILURE_REDIRECT);

	try {
		const tokens = await exchangeGoogleCode(code);
		const profile = await getGoogleProfile(tokens.access_token);

		if (!profile.email_verified) {
			return res.redirect(process.env.OAUTH_FAILURE_REDIRECT);
		}

		const user = await findOrCreateUser({
			email: profile.email,
			fullname: profile.name,
			username: profile.email.split("@")[0],
			provider: "google",
		});
		if (user.isActive === false)
			return res.redirect(process.env.OAUTH_FAILURE_REDIRECT);

		await issueTokensAndRedirect(user, req, res);
	} catch (err) {
		console.error("[OAuth] Google callback error:", err);
		res.redirect(process.env.OAUTH_FAILURE_REDIRECT);
	}
};

// ── GitHub ─────────────────────────────────────────────────────────────────────
const gitHubRedirect = (req, res) => beginOAuth(req, res, getGitHubAuthUrl);

const gitHubCallback = async (req, res) => {
	const { code, error } = req.query;
	if (!validateOAuthState(req, res))
		return res.redirect(process.env.OAUTH_FAILURE_REDIRECT);
	if (error || !code) return res.redirect(process.env.OAUTH_FAILURE_REDIRECT);

	try {
		const tokens = await exchangeGitHubCode(code);
		const profile = await getGitHubProfile(tokens.access_token);

		if (!profile.email) {
			return res.redirect(process.env.OAUTH_FAILURE_REDIRECT);
		}

		const user = await findOrCreateUser({
			email: profile.email,
			fullname: profile.name,
			username: profile.login,
			provider: "github",
		});
		if (user.isActive === false)
			return res.redirect(process.env.OAUTH_FAILURE_REDIRECT);

		await issueTokensAndRedirect(user, req, res);
	} catch (err) {
		console.error("[OAuth] GitHub callback error:", err);
		res.redirect(process.env.OAUTH_FAILURE_REDIRECT);
	}
};

module.exports = {
	googleRedirect,
	googleCallback,
	gitHubRedirect,
	gitHubCallback,
};
