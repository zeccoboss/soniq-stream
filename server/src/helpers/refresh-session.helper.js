const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const UserModel = require("../models/user.model");
const { cookieOptions } = require("./cookie-options.helper");

const MAX_SESSIONS = 5; // devices/browsers per account
const SESSION_MS = 7 * 24 * 60 * 60 * 1000; // same as the cookie lifetime
const GRACE_MS = 60 * 1000; // an old cookie still works this long after rotation

const hashToken = (token) =>
	crypto.createHash("sha256").update(token).digest("hex");

// jti makes every token unique, even two issued in the same second
const signRefreshToken = (userId) =>
	jwt.sign(
		{ _id: userId, jti: crypto.randomUUID() },
		process.env.REFRESH_TOKEN_SECRET,
		{ expiresIn: "7d" },
	);

const deviceLabel = (req) =>
	String(req.get("user-agent") || "unknown").slice(0, 120);

const newEntry = (token, req, now) => ({
	hash: hashToken(token),
	device: deviceLabel(req),
	createdAt: now,
	issuedAt: now,
});

// Login / OAuth: ADD a session. Other devices stay logged in.
const startSession = async (user, req, res) => {
	const token = signRefreshToken(user._id);
	const now = new Date();

	// forget sessions whose cookie has already expired
	await UserModel.updateOne(
		{ _id: user._id },
		{
			$pull: {
				refreshTokens: { issuedAt: { $lt: new Date(now - SESSION_MS) } },
			},
		},
	);
	await UserModel.updateOne(
		{ _id: user._id },
		{
			$unset: { refreshToken: "" }, // legacy single-token field
			$push: {
				refreshTokens: {
					$each: [newEntry(token, req, now)],
					$slice: -MAX_SESSIONS, // keep the newest 5, oldest drops
				},
			},
		},
	);

	res.cookie("jwt", token, cookieOptions);
};

// Refresh: swap THIS device's token for a new one (atomic).
// Returns the user, or null if the cookie doesn't belong to any session.
const rotateSession = async (token, decoded, req, res) => {
	const h = hashToken(token);
	const now = new Date();
	const newToken = signRefreshToken(decoded._id);
	const newHash = hashToken(newToken);
	const projection = "-password -verificationToken -passwordVerificationToken";

	// matches the current token, or the previous one inside the grace window
	// (a lost response on mobile data would otherwise log the device out)
	const matches = [{ hash: h }, { prevHash: h, prevUntil: { $gt: now } }];

	let user = await UserModel.findOneAndUpdate(
		{ _id: decoded._id, refreshTokens: { $elemMatch: { $or: matches } } },
		{
			$set: {
				"refreshTokens.$[s].hash": newHash,
				"refreshTokens.$[s].prevHash": h,
				"refreshTokens.$[s].prevUntil": new Date(now.getTime() + GRACE_MS),
				"refreshTokens.$[s].issuedAt": now,
			},
		},
		{
			arrayFilters: [
				{
					$or: [
						{ "s.hash": h },
						{ "s.prevHash": h, "s.prevUntil": { $gt: now } },
					],
				},
			],
			returnDocument: "after",
			projection,
		},
	);

	// Sessions created before this deploy still have the old single token.
	// Convert them quietly so nobody gets logged out by the release.
	if (!user) {
		user = await UserModel.findOneAndUpdate(
			{ _id: decoded._id, refreshToken: token },
			{
				$unset: { refreshToken: "" },
				$push: {
					refreshTokens: {
						$each: [newEntry(newToken, req, now)],
						$slice: -MAX_SESSIONS,
					},
				},
			},
			{ returnDocument: "after", projection },
		);
	}

	if (!user) return null;
	res.cookie("jwt", newToken, cookieOptions);
	return user;
};

// Logout: remove only THIS device's session.
const revokeSession = async (token) => {
	const h = hashToken(token);
	const decoded = jwt.decode(token); // no verify needed, we only look the user up
	if (!decoded?._id) return;

	const mine = [{ hash: h }, { prevHash: h }];
	await UserModel.updateOne(
		{ _id: decoded._id },
		{ $pull: { refreshTokens: { $or: mine } } },
	);
	await UserModel.updateOne(
		{ _id: decoded._id, refreshToken: token },
		{ $unset: { refreshToken: "" } },
	);
};

// Password changes invalidate every device except the session making the change.
const revokeOtherSessions = async (userId, currentToken) => {
	const update = { $unset: { refreshToken: "" } };
	if (currentToken) {
		const h = hashToken(currentToken);
		update.$pull = {
			refreshTokens: {
				$and: [{ hash: { $ne: h } }, { prevHash: { $ne: h } }],
			},
		};
	} else {
		update.$set = { refreshTokens: [] };
	}
	await UserModel.updateOne({ _id: userId }, update);
};

module.exports = { startSession, rotateSession, revokeSession, revokeOtherSessions };
