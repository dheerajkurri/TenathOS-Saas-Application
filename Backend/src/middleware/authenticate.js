import jwt from "jsonwebtoken";
import { config } from "../config/env.js";
import User from "../models/User.js";

export async function authenticate(req, res, next) {
  const authorization = req.get("authorization");
  const tokenMatch = /^Bearer ([^\s]+)$/i.exec(authorization ?? "");

  if (!tokenMatch) {
    return res.status(401).json({ message: "Authentication required." });
  }

  try {
    const payload = jwt.verify(tokenMatch[1], config.jwtSecret);
    if (
      typeof payload !== "object" ||
      payload === null ||
      typeof payload.sub !== "string" ||
      !/^[a-f\d]{24}$/i.test(payload.sub)
    ) {
      return res.status(401).json({ message: "Invalid or expired token." });
    }

    const user = await User.findById(payload.sub)
      .select("fullName email organizationId role")
      .lean();

    if (!user) {
      return res.status(401).json({ message: "Invalid or expired token." });
    }

    req.user = user;
    return next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ message: "Invalid or expired token." });
    }

    return next(error);
  }
}
