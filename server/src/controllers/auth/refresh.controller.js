const jwt = require("jsonwebtoken");
const { promisify } = require("util");
const { clearCookieOptions } = require("../../helpers/cookie-options.helper");
const { rotateSession } = require("../../helpers/refresh-session.helper");
const appConfig = require("../../config/app.config");

const verifyToken = promisify(jwt.verify);

const handleRefreshToken = async (req, res) => {
	const refreshToken = req.cookies?.jwt;
	if (!refreshToken) {
		return res.status(401).json({
			success: false,
			code: "UNAUTHENTICATED",
			message: "No refresh token",
		});
	}

	try {
		// 1. Is the cookie a real, unexpired refresh token?
		let decoded;
		try {
			decoded = await verifyToken(
				refreshToken,
				process.env.REFRESH_TOKEN_SECRET,
			);
		} catch (verifyErr) {
			res.clearCookie("jwt", clearCookieOptions);
			return res.status(403).json({
				success: false,
				code:
					verifyErr.name === "TokenExpiredError"
						? "TOKEN_EXPIRED"
						: "UNAUTHENTICATED",
				message: "Forbidden",
			});
		}

		// 2. Does it belong to one of this user's sessions? Rotate it.
		const user = await rotateSession(refreshToken, decoded, req, res);
		if (!user) {
			res.clearCookie("jwt", clearCookieOptions);
			return res.status(403).json({
				success: false,
				code: "UNAUTHENTICATED",
				message: "Forbidden",
			});
		}

		// 3. New access token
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

		return res.status(200).json({ success: true, accessToken });
	} catch (err) {
		console.error("[Refresh] handleRefreshToken:", err);
		return res
			.status(500)
			.json({ success: false, message: "Internal server error" });
	}
};

module.exports = { handleRefreshToken };
