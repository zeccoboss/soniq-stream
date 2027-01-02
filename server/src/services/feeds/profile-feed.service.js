const User = require("../../models/user.model");
const Settings = require("../../models/settings.model");
const { withPreviewCovers } = require("./library-feed.service");

/**
 * Fetches the public profile data for a specific user.
 * @param {string} identifier - Can be the user's uuid or username.
 * @returns {Promise<Object>} The public profile data.
 */
const getPublicProfile = async (identifier, viewerId = null) => {
	try {
		const query =
			identifier.length > 30
				? { uuid: identifier }
				: { username: identifier };

		const profile = await User.findOne(query)
			.select(
				"uuid firstName lastName fullname username displayName bio createdAt followersId followingId avatar banner uploadsTracksId playlistIds",
			)
			.populate("avatar banner")
			.populate({
				path: "uploadsTracksId",
				select:
					"title artist duration cover uuid user createdAt visibility",
				match: { visibility: "public" },
				populate: [
					{ path: "cover", select: "storage name" },
					{ path: "user", select: "uuid username displayName" },
				],
			})
			.populate({
				path: "playlistIds",
				select: "name uuid cover trackIds visibility",
				match: { visibility: "public" },
				populate: { path: "cover", select: "storage name" },
			});

		if (!profile) {
			const err = new Error("Profile not found");
			err.status = 404;
			throw err;
		}

		const isOwnProfile = viewerId
			? String(profile._id) === String(viewerId)
			: false;
		const viewerIsFollowing =
			viewerId && !isOwnProfile
				? profile.followersId.some(
						(id) => id.toString() === viewerId.toString(),
					)
				: false;

		// ── Privacy: what is this viewer allowed to see? ──
		const settings = await Settings.findOne({ user: profile._id })
			.select("visibility privacy")
			.lean();
		const visibility = settings?.visibility ?? "public";
		const privacy = {
			showProfilePicture: true,
			showPlaylists: true,
			showFollowers: true,
			...(settings?.privacy ?? {}),
		};

		const canSeeContent =
			isOwnProfile ||
			visibility === "public" ||
			(visibility === "followers" && viewerIsFollowing);
		// per-flag: the owner sees everything, others need access AND the flag on
		const show = (flag) =>
			isOwnProfile || (canSeeContent && privacy[flag] !== false);
		const playlistDocs = show("showPlaylists")
			? (profile.playlistIds ?? []).map((playlist) => playlist.toObject())
			: [];
		const publicPlaylists = (await withPreviewCovers(playlistDocs, viewerId)).map(
			({ trackIds, ...playlist }) => ({
				...playlist,
				trackCount: trackIds?.length ?? 0,
				previewCovers: playlist.cover?.storage
					? []
					: (playlist.previewCovers ?? []),
			}),
		);

		return {
			restricted: !canSeeContent,
			visibility,
			identity: {
				uuid: profile.uuid,
				fullname: canSeeContent ? profile.fullname : null,
				displayName:
					profile.displayName ||
					(canSeeContent ? profile.fullname : profile.username),
				username: profile.username,
				bio: canSeeContent ? profile.bio : null,
				avatar:
					isOwnProfile || privacy.showProfilePicture !== false
						? profile.avatar?.url || null
						: null,
				banner: canSeeContent ? profile.banner?.url || null : null,
				createdAt: canSeeContent ? profile.createdAt || null : null,
			},
			stats: {
				followersCount: show("showFollowers")
					? profile.followersId?.length || 0
					: null,
				followingCount: show("showFollowers")
					? profile.followingId?.length || 0
					: null,
				totalUploads: canSeeContent
					? profile.uploadsTracksId?.length || 0
					: null,
			},
			viewer: {
				isOwnProfile,
				isFollowing: viewerIsFollowing,
			},
			content: {
				publicTracks: canSeeContent ? profile.uploadsTracksId || [] : [],
				publicPlaylists,
			},
		};
	} catch (error) {
		console.error("Profile Service Error:", error.message);
		throw error;
	}
};

module.exports = { getPublicProfile };

const searchUsersByUsername = async ({ q, limit = 10 }) => {
	if (!q || q.trim().length < 2) return [];

	const safeRegex = q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const limitNum = Math.min(25, Math.max(1, parseInt(limit) || 10));

	return User.find({ username: { $regex: safeRegex, $options: "i" } })
		.select("uuid username displayName avatar isVerified")
		.limit(limitNum)
		.lean();
};

module.exports = {
	getPublicProfile,
	searchUsersByUsername,
};
