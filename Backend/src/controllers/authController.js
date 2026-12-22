import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { config } from "../config/env.js";
import Organization from "../models/Organization.js";
import User from "../models/User.js";
import {
  firstValidationError,
  hasOnlyFields,
  normalizeEmail,
  normalizeName,
  normalizeRequestBody,
  validateEmail,
  validateName,
  validatePassword,
} from "../utils/requestValidation.js";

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
    const body = normalizeRequestBody(req.body);
    const fullName = normalizeName(body.fullName);
    const organizationName = normalizeName(body.organizationName);
    const email = normalizeEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    const validationError = firstValidationError(
      validateName(fullName, "Full name"),
      validateName(organizationName, "Organization name"),
      validateEmail(email),
      validatePassword(password)
    );
    if (validationError) return res.status(400).json({ message: validationError });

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
    const body = normalizeRequestBody(req.body);
    const email = normalizeEmail(body.email);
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
    if (!hasOnlyFields(req.body, ["fullName"])) {
      return res.status(400).json({ message: "Only the full name can be updated." });
    }

    const fullName = normalizeName(req.body.fullName);
    const validationError = validateName(fullName, "Full name");
    if (validationError) return res.status(400).json({ message: validationError });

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
