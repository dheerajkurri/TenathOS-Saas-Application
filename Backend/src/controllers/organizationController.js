import bcrypt from "bcryptjs";
import Organization from "../models/Organization.js";
import User from "../models/User.js";
import {
  firstValidationError,
  hasOnlyFields,
  normalizeEmail,
  normalizeName,
  validateEmail,
  validateName,
  validatePassword,
} from "../utils/requestValidation.js";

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
    if (!hasOnlyFields(req.body, ["name"])) {
      return res.status(400).json({ message: "Only the organization name can be updated." });
    }

    const name = normalizeName(req.body.name);
    const validationError = validateName(name, "Organization name");
    if (validationError) return res.status(400).json({ message: validationError });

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
    if (!hasOnlyFields(req.body, ["fullName", "email", "password"])) {
      return res.status(400).json({
        message: "Role is assigned by the server; provide member details only.",
      });
    }

    const fullName = normalizeName(req.body.fullName);
    const email = normalizeEmail(req.body.email);
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const validationError = firstValidationError(
      validateName(fullName, "Full name"),
      validateEmail(email),
      validatePassword(password)
    );
    if (validationError) return res.status(400).json({ message: validationError });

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
