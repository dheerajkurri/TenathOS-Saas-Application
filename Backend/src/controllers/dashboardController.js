import Organization from "../models/Organization.js";
import User from "../models/User.js";

const recentUsersLimit = 5;

export async function getDashboardSummary(req, res, next) {
  try {
    const organizationId = req.user.organizationId;
    const [organization, roleCounts, recentUsers] = await Promise.all([
      Organization.findById(organizationId).select("name").lean(),
      User.aggregate([
        { $match: { organizationId } },
        { $group: { _id: "$role", count: { $sum: 1 } } },
      ]),
      User.find({ organizationId })
        .select("fullName email role createdAt")
        .sort({ createdAt: -1, _id: -1 })
        .limit(recentUsersLimit)
        .lean(),
    ]);

    if (!organization) {
      return res.status(404).json({ message: "Organization not found." });
    }

    const counts = Object.fromEntries(
      roleCounts.map(({ _id, count }) => [_id, count])
    );
    const totalUsers = roleCounts.reduce((total, role) => total + role.count, 0);

    return res.status(200).json({
      dashboard: {
        organization: {
          id: organization._id.toString(),
          name: organization.name,
        },
        metrics: {
          totalUsers,
          adminCount: counts.admin || 0,
          memberCount: counts.member || 0,
        },
        recentUsers: recentUsers.map((user) => ({
          id: user._id.toString(),
          fullName: user.fullName,
          email: user.email,
          role: user.role,
          joinedAt: user.createdAt,
        })),
      },
    });
  } catch (error) {
    return next(error);
  }
}
