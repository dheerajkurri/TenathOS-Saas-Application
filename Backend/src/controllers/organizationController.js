import bcrypt from "bcryptjs";
import Organization from "../models/Organization.js";
import User from "../models/User.js";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const passwordRounds = 12;

function publicMember(user) {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export async function getOrganization(req, res, next) {
  try {
    const organization = await Organization.findById(req.user.organizationId).lean();

    if (!organization) {
      return res.status(404).json({ message: "Organization not found." });
    }

    return res.status(200).json({
      organization: {
        id: organization._id.toString(),
        name: organization.name,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateOrganization(req, res, next) {
  try {
    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body) ||
      Object.keys(req.body).some((key) => key !== "name")
    ) {
      return res.status(400).json({ message: "Only the organization name can be updated." });
    }

    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    if (!name || name.length > 120) {
      return res
        .status(400)
        .json({ message: "Organization name is required (maximum 120 characters)." });
    }

    const organization = await Organization.findOneAndUpdate(
      { _id: req.user.organizationId },
      { $set: { name } },
      { returnDocument: "after", runValidators: true }
    );

    if (!organization) {
      return res.status(404).json({ message: "Organization not found." });
    }

    return res.status(200).json({
      organization: {
        id: organization._id.toString(),
        name: organization.name,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listMembers(req, res, next) {
  try {
    const members = await User.find({ organizationId: req.user.organizationId })
      .select("fullName email role createdAt")
      .sort({ createdAt: 1 })
      .lean();

    return res.status(200).json({ members: members.map(publicMember) });
  } catch (error) {
    return next(error);
  }
}

export async function createMember(req, res, next) {
  try {
    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body) ||
      Object.prototype.hasOwnProperty.call(req.body, "role") ||
      Object.keys(req.body).some((key) => !["fullName", "email", "password"].includes(key))
    ) {
      return res.status(400).json({
        message: "Role is assigned by the server; provide member details only.",
      });
    }

    const fullName = typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";

    if (!fullName || fullName.length > 120) {
      return res.status(400).json({ message: "Full name is required (maximum 120 characters)." });
    }

    if (email.length > 254 || !emailPattern.test(email)) {
      return res.status(400).json({ message: "Enter a valid email address." });
    }

    if (password.length < 8 || password.length > 72) {
      return res
        .status(400)
        .json({ message: "Password must be between 8 and 72 characters." });
    }

    if (await User.exists({ email })) {
      return res.status(409).json({ message: "An account with this email already exists." });
    }

    const user = await User.create({
      fullName,
      email,
      passwordHash: await bcrypt.hash(password, passwordRounds),
      organizationId: req.user.organizationId,
      role: "member",
    });

    return res.status(201).json({
      message: "Member created successfully.",
      user: publicMember(user),
    });
  } catch (error) {
    return next(error);
  }
}
