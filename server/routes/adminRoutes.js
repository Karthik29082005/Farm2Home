import { Router } from "express";
import { z } from "zod";
import { provisionDeliveryPartner } from "../controllers/userController.js";
import * as deliveryController from "../controllers/deliveryController.js";
import * as adminMarketplaceController from "../controllers/adminMarketplaceController.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { loginUser, setSessionCookies } from "../services/authService.js";
import { adminTraceabilityRoutes } from "./traceabilityRoutes.js";

const router = Router();

router.post(
  "/auth/login",
  validateBody(
    z
      .object({
        email: z.string().trim().email().max(254),
        password: z.string().min(1).max(128),
      })
      .strict(),
  ),
  asyncHandler(async (request, response) => {
    const result = await loginUser(request.validatedBody, "admin");
    setSessionCookies(response, result.tokens);
    response.status(200).json({ user: result.user });
  }),
);

router.post(
  "/delivery-partners",
  authenticate,
  requireRole("admin"),
  validateBody(
    z
      .object({
        name: z.string().trim().min(1).max(120),
        email: z.string().trim().email().max(254),
        password: z.string().min(12).max(128),
      })
      .strict(),
  ),
  asyncHandler(provisionDeliveryPartner),
);

router.use(authenticate, requireRole("admin"));
router.get("/farmers", asyncHandler(adminMarketplaceController.getFarmers));
router.post(
  "/farmers/:farmerId/approve",
  validateBody(z.object({ reviewNote: z.string().trim().max(1000).optional() }).strict()),
  asyncHandler(adminMarketplaceController.approveFarmer),
);
router.post(
  "/farmers/:farmerId/reject",
  validateBody(
    z
      .object({ reviewNote: z.string().trim().min(1).max(1000) })
      .strict(),
  ),
  asyncHandler(adminMarketplaceController.rejectFarmer),
);
router.get("/products", asyncHandler(adminMarketplaceController.getProducts));
router.patch(
  "/products/:productId/status",
  validateBody(z.object({ isAvailable: z.boolean() }).strict()),
  asyncHandler(adminMarketplaceController.patchProductStatus),
);
router.get("/delivery-assignments", asyncHandler(deliveryController.adminAssignments));
router.post(
  "/delivery-assignments",
  validateBody(
    z.object({ orderId: z.string().regex(/^[a-f\d]{24}$/i), partnerId: z.string().regex(/^[a-f\d]{24}$/i) }).strict(),
  ),
  asyncHandler(deliveryController.adminAssign),
);
router.use(adminTraceabilityRoutes);

export default router;
