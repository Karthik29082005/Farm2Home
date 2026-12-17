import { Router } from "express";
import { z } from "zod";
import * as authController from "../controllers/authController.js";
import { authenticate } from "../middleware/auth.js";
import { requireCsrf } from "../middleware/csrf.js";
import { validateBody } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();
const email = z.string().trim().email().max(254);
const password = z.string().min(12).max(128);
const registrationSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    email,
    password,
    role: z.enum(["customer", "farmer"]),
  })
  .strict();
const loginSchema = z
  .object({
    email,
    password: z.string().min(1).max(128),
  })
  .strict();

router.post(
  "/register",
  validateBody(registrationSchema),
  asyncHandler(authController.register),
);
router.post("/login", validateBody(loginSchema), asyncHandler(authController.login));
router.post("/refresh", requireCsrf, asyncHandler(authController.refresh));
router.post("/logout", requireCsrf, asyncHandler(authController.logout));
router.get("/me", authenticate, authController.currentUser);

export default router;
