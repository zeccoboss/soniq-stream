const jwt = require("jsonwebtoken");
const { promisify } = require("util");
const UserModel = require("../models/user.model");

const verifyToken = promisify(jwt.verify);

const verifyJWT = async (req, res, next) => {
	const authHeader = req.headers.authorization || req.headers.Authorization;

	if (!authHeader?.startsWith("Bearer ")) {
		return res.status(401).json({
			code: "UNAUTHENTICATED",
			message: "Access token is missing or invalid format.",
		});
	}

	const token = authHeader.split(" ")[1];

	let decoded;
	try {
		decoded = await verifyToken(token, process.env.ACCESS_TOKEN_SECRET);
	} catch (err) {
		if (err.name === "TokenExpiredError") {
			return res.status(401).json({
				code: "TOKEN_EXPIRED",
				message: "Access token has expired.",
			});
		}
		return res.status(403).json({
			code: "INVALID_TOKEN",
			message: "Forbidden: Invalid token.",
		});
	}

	try {
		// Using _id to match what was signed in handleLogin
		const user = await UserModel.findById(decoded.UserInfo._id).select(
			"isActive roles",
		);

		// Account was deleted while the person was still signed in.
		// 401 + code lets the client end the session instead of retrying forever.
		if (!user) {
			return res.status(401).json({
				code: "ACCOUNT_DELETED",
				message: "This account no longer exists.",
			});
		}

		// Account was banned while the person was still signed in.
		if (!user.isActive) {
			return res.status(403).json({
				code: "ACCOUNT_SUSPENDED",
				message: "Your account has been suspended.",
			});
		}

		// Attach data to request for downstream middlewares
		const roles = user.roles ?? [];
		req.user = { ...decoded.UserInfo, roles };
		req.roles = roles;

		next();
	} catch (dbError) {
		console.error("[VerifyJWT DB Error]:", dbError);
		return res.status(500).json({ message: "Internal server error." });
	}
};

module.exports = verifyJWT;
