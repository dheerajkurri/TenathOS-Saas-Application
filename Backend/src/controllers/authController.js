import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { config } from "../config/env.js";
import Organization from "../models/Organization.js";
import User from "../models/User.js";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const passwordRounds = 12;

function createToken(user) {
  return jwt.sign({ sub: user._id.toString() }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
}

function publicUser(user) {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    organizationId: user.organizationId.toString(),
    role: user.role,
  };
}

export async function register(req, res, next) {
  try {
    const body =
      req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const organizationName =
      typeof body.organizationName === "string"
        ? body.organizationName.trim()
        : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!fullName || fullName.length > 120) {
      return res.status(400).json({ message: "Full name is required (maximum 120 characters)." });
    }

    if (!organizationName || organizationName.length > 120) {
      return res
        .status(400)
        .json({ message: "Organization name is required (maximum 120 characters)." });
    }

    if (email.length > 254 || !emailPattern.test(email)) {
      return res.status(400).json({ message: "Enter a valid email address." });
    }

    if (password.length < 8 || password.length > 72) {
      return res
        .status(400)
        .json({ message: "Password must be between 8 and 72 characters." });
    }

    const existingUser = await User.exists({ email });
    if (existingUser) {
      return res.status(409).json({ message: "An account with this email already exists." });
    }

    const passwordHash = await bcrypt.hash(password, passwordRounds);
    const organization = await Organization.create({ name: organizationName });

    let user;
    try {
      user = await User.create({
        fullName,
        email,
        passwordHash,
        organizationId: organization._id,
        role: "admin",
      });
    } catch (error) {
      await Organization.deleteOne({ _id: organization._id });
      throw error;
    }

    return res.status(201).json({
      message: "Account created successfully.",
      token: createToken(user),
      user: publicUser(user),
    });
  } catch (error) {
    return next(error);
  }
}

export async function login(req, res, next) {
  try {
    const body =
      req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required." });
    }

    const user = await User.findOne({ email }).select("+passwordHash");
    const passwordMatches = user
      ? await bcrypt.compare(password, user.passwordHash)
      : false;

    if (!user || !passwordMatches) {
      return res.status(401).json({ message: "Email or password is incorrect." });
    }

    return res.status(200).json({
      message: "Signed in successfully.",
      token: createToken(user),
      user: publicUser(user),
    });
  } catch (error) {
    return next(error);
  }
}

export function getCurrentUser(req, res) {
  return res.status(200).json({ user: publicUser(req.user) });
}

export async function updateCurrentUser(req, res, next) {
  try {
    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body) ||
      Object.keys(req.body).some((key) => key !== "fullName")
    ) {
      return res.status(400).json({ message: "Only the full name can be updated." });
    }

    const fullName = typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";
    if (!fullName || fullName.length > 120) {
      return res.status(400).json({ message: "Full name is required (maximum 120 characters)." });
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { fullName } },
      { returnDocument: "after", runValidators: true }
    )
      .select("fullName email organizationId role")
      .lean();

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    return res.status(200).json({
      message: "Profile updated successfully.",
      user: publicUser(user),
    });
  } catch (error) {
    return next(error);
  }
}
