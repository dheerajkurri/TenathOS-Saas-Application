import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  getCurrentUser,
  login,
  register,
  updateCurrentUser,
} from "../controllers/authController.js";
import { authenticate } from "../middleware/authenticate.js";

const router = Router();
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many login attempts. Please try again later." },
});

router.post("/register", register);
router.post("/login", loginLimiter, login);
router.patch("/me", authenticate, updateCurrentUser);
router.get("/me", authenticate, getCurrentUser);

export default router;
