import { Router } from "express";
import { z } from "zod";
import * as userController from "../controllers/userController.js";
import { authenticate } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();
const addressSchema = z
  .object({
    label: z.string().trim().max(40).optional(),
    recipientName: z.string().trim().min(1).max(100),
    phone: z.string().trim().min(7).max(24),
    line1: z.string().trim().min(1).max(160),
    line2: z.string().trim().max(160).optional(),
    city: z.string().trim().min(1).max(80),
    state: z.string().trim().min(1).max(80),
    postalCode: z.string().trim().min(1).max(16),
    location: z
      .object({
        type: z.literal("Point"),
        coordinates: z.tuple([
          z.number().min(-180).max(180),
          z.number().min(-90).max(90),
        ]),
      })
      .optional(),
  })
  .strict();

router.use(authenticate);
router.get("/me", userController.getProfile);
router.patch(
  "/me",
  validateBody(
    z
      .object({
        name: z.string().trim().min(1).max(120).optional(),
        phone: z
          .string()
          .trim()
          .max(24)
          .refine((value) => value.length === 0 || value.length >= 7)
          .optional(),
      })
      .strict()
      .refine((value) => Object.keys(value).length > 0),
  ),
  asyncHandler(userController.updateProfile),
);
router.get("/me/addresses", (request, response) => {
  response.status(200).json({ addresses: request.user.addresses });
});
router.post(
  "/me/addresses",
  validateBody(addressSchema),
  asyncHandler(userController.addAddress),
);
router.patch(
  "/me/addresses/:addressId",
  validateBody(
    addressSchema
      .partial()
      .strict()
      .refine((value) => Object.keys(value).length > 0),
  ),
  asyncHandler(userController.updateAddress),
);
router.delete(
  "/me/addresses/:addressId",
  asyncHandler(userController.deleteAddress),
);

export default router;
