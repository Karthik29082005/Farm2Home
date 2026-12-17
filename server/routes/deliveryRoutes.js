import { Router } from "express";
import { z } from "zod";
import * as deliveryController from "../controllers/deliveryController.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.use(authenticate, requireRole("delivery"));
router.get("/me/deliveries", asyncHandler(deliveryController.listMine));
router.patch(
  "/me/deliveries/:deliveryId/status",
  validateBody(z.object({ status: z.enum(["accepted", "pickedUp", "inTransit", "delivered"]) }).strict()),
  asyncHandler(deliveryController.transitionMine),
);
router.post(
  "/me/deliveries/:deliveryId/location",
  validateBody(z.object({
    longitude: z.number().min(-180).max(180),
    latitude: z.number().min(-90).max(90),
    accuracyMetres: z.number().min(0).max(10000).optional(),
  }).strict()),
  asyncHandler(deliveryController.updateLocation),
);

export default router;
