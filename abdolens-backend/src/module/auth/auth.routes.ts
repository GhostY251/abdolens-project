import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../../config/env.js";
import { authenticate } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validateBody.js";
import { login, me,logout } from "./auth.controller.js";
import { loginSchema } from "./auth.schemas.js";


// Stops password guessing: only FAILED attempts are counted.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.LOGIN_MAX_FAILED_ATTEMPTS,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.statusCode < 400 || res.statusCode === 409,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many failed attempts. Try again in 15 minutes." },
});

export const authRouter = Router();

authRouter.post("/login", loginLimiter, validateBody(loginSchema), login);
authRouter.post("/logout",authenticate, logout )
authRouter.get("/me", authenticate, me);