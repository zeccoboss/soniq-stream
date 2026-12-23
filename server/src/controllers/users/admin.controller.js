const User = require("../../models/user.model");
const Track = require("../../models/track.model");
const { rolesList } = require("../../config/roles-list.config");
const { removeTrack } = require("../../services/track/remove-track.service");
const {
	getDashboardStats,
	getUsersFeed,
	getTracksFeed,
	getReportsFeed,
	getAdminOverview,
	resolveReport,
} = require("../../services/admin");
const {
	sanitizeUserData,
	sanitizeReportData,
} = require("../../services/dto.service");

// @route PATCH /api/v1/admin/reports/:uuid
const updateReportStatus = async (req, res) => {
	try {
		const { uuid } = req.params;
		const { status, resolutionNote } = req.body;

		const report = await resolveReport({
			uuid,
			adminId: req.user._id,
			status,
			resolutionNote,
		});

		res.json({
			success: true,
			message: `Report marked as ${status}`,
			data: sanitizeReportData(report),
		});
	} catch (error) {
		const httpStatus = error.status || 500;
		res.status(httpStatus).json({
			message:
				httpStatus === 500 ? "Failed to update report" : error.message,
		});
	}
};

// @route GET /api/v1/admin/overview
const getOverview = async (req, res) => {
	try {
		const data = await getAdminOverview();

		// Log the overview data for debugging purposes
		// console.log("[Admin] getOverview data:", data);

		res.json({ success: true, data });
	} catch (error) {
		console.error("[Admin] getOverview:", error);
		res.status(500).json({ message: "Failed to fetch admin overview" });
	}
};

// @route GET /api/v1/admin/stats
const getStats = async (req, res) => {
	try {
		const data = await getDashboardStats();
		res.json({ success: true, data });
	} catch (error) {
		console.error("[Admin] getStats:", error);
		res.status(500).json({ message: "Failed to fetch dashboard stats" });
	}
};

// @route GET /api/v1/admin/users
const getUsers = async (req, res) => {
	try {
		const { limit, cursor, order, q } = req.query;
		const result = await getUsersFeed({ limit, cursor, order, q });
		res.json({ success: true, ...result });
	} catch (error) {
		console.error("[Admin] getUsers:", error);
		res.status(500).json({ message: "Error fetching users" });
	}
};

// @route GET /api/v1/admin/tracks
const getTracks = async (req, res) => {
	try {
		const { limit, cursor, order, q } = req.query;
		const result = await getTracksFeed({ limit, cursor, order, q });
		res.json({ success: true, ...result });
	} catch (error) {
		console.error("[Admin] getTracks:", error);
		res.status(500).json({ message: "Error fetching tracks" });
	}
};

// @route GET /api/v1/admin/reports
const getReports = async (req, res) => {
	try {
		const { limit, cursor } = req.query;
		const result = await getReportsFeed({ limit, cursor });

		// Log the result for debugging purposes
		console.log("[Admin] getReports result:", result);

		res.json({ success: true, ...result });
	} catch (error) {
		console.error("[Admin] getReports:", error);
		res.status(500).json({ message: "Error fetching reports" });
	}
};

// @route DELETE /api/v1/admin/tracks/:uuid
const deleteTrackAsAdmin = async (req, res) => {
	try {
		const track = await Track.findOne({ uuid: req.params.uuid });
		if (!track) {
			return res
				.status(404)
				.json({ success: false, message: "Track not found" });
		}

		await removeTrack(track);
		console.log(`[Admin] ${req.user._id} deleted track ${req.params.uuid}`);

		res.json({
			success: true,
			message: "Track permanently removed by Admin",
		});
	} catch (error) {
		console.error("[Admin] deleteTrackAsAdmin:", error);
		res.status(500).json({ success: false, message: "Delete failed" });
	}
};

// @route PATCH /api/v1/admin/users/:uuid/role
const updateUserRole = async (req, res) => {
	try {
		const { uuid } = req.params;
		const newRole = Number(req.body.newRole);

		if (!Object.values(rolesList).includes(newRole)) {
			return res.status(400).json({ message: "Invalid role code" });
		}

		const target = await User.findOne({ uuid }).select("_id roles username");
		if (!target) return res.status(404).json({ message: "User not found" });

		// Never let an admin change their own role (prevents self-lockout)
		if (String(target._id) === String(req.user._id)) {
			return res
				.status(400)
				.json({ message: "You cannot change your own role" });
		}

		// Never remove the last admin
		const targetIsAdmin = target.roles.includes(rolesList.Admin);
		if (targetIsAdmin && newRole !== rolesList.Admin) {
			const adminCount = await User.countDocuments({
				roles: rolesList.Admin,
			});
			if (adminCount <= 1) {
				return res
					.status(400)
					.json({ message: "Cannot demote the last admin" });
			}
		}

		const user = await User.findByIdAndUpdate(
			target._id,
			{ $set: { roles: [newRole] } },
			{ returnDocument: "after" },
		);

		console.log(`[Admin] ${req.user._id} set role ${newRole} on ${uuid}`);
		res.json({
			success: true,
			message: `Role updated for ${user.username}`,
			data: sanitizeUserData(user),
		});
	} catch (error) {
		console.error("[Admin] updateUserRole:", error);
		res.status(500).json({ message: "Role update failed" });
	}
};

// @route PATCH /api/v1/admin/users/:uuid/status
const toggleUserStatus = async (req, res) => {
	try {
		const { uuid } = req.params;

		const user = await User.findOne({ uuid }).select(
			"_id isActive roles username",
		);
		if (!user) return res.status(404).json({ message: "User not found" });

		if (String(user._id) === String(req.user._id)) {
			return res
				.status(400)
				.json({ message: "You cannot ban your own account" });
		}
		// Admins must be demoted first, so one account can't ban all the others
		if (user.isActive && user.roles.includes(rolesList.Admin)) {
			return res
				.status(400)
				.json({ message: "Demote this admin before banning them" });
		}

		const nextActive = !user.isActive;
		// Atomic update (no full-document validation). Banning also kills the refresh token.
		await User.updateOne(
			{ _id: user._id },
			nextActive
				? { $set: { isActive: true } }
				: {
						$set: { isActive: false },
						$unset: { refreshToken: "", refreshTokens: "" },
					},
		);

		console.log(`[Admin] ${req.user._id} set ${uuid} active=${nextActive}`);
		res.json({
			success: true,
			message: `User ${user.username} is now ${nextActive ? "Active" : "Banned"}`,
			isActive: nextActive,
		});
	} catch (error) {
		console.error("[Admin] toggleUserStatus:", error);
		res.status(500).json({ message: "Status toggle failed" });
	}
};

// @route PATCH /api/v1/admin/users/:uuid/verify
const verifyUserAsAdmin = async (req, res) => {
	try {
		const { uuid } = req.params;

		// Atomic: only matches if the user exists AND is still unverified.
		// Two admins clicking at once → the second one matches nothing.
		const user = await User.findOneAndUpdate(
			{ uuid, verified: false },
			{
				$set: {
					verified: true,
					verificationToken: null,
					verificationTokenExpiry: null,
				},
			},
			{ new: true, projection: "username uuid verified" },
		);

		if (!user) {
			// Nothing matched: either no such user, or already verified
			const exists = await User.exists({ uuid });
			return res.status(exists ? 409 : 404).json({
				message: exists ? "User is already verified" : "User not found",
			});
		}

		console.log(`[Admin] ${req.user._id} verified ${uuid}`);
		res.json({
			success: true,
			message: `${user.username} has been verified`,
			isVerified: true,
		});
	} catch (error) {
		console.error("[Admin] verifyUserAsAdmin:", error);
		res.status(500).json({ message: "Verification failed" });
	}
};

module.exports = {
	getOverview,
	getStats,
	getUsers,
	getTracks,
	getReports,
	deleteTrackAsAdmin,
	updateUserRole,
	toggleUserStatus,
	updateReportStatus,
	verifyUserAsAdmin,
};
