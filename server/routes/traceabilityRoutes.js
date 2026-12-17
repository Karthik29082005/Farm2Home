import { Router } from "express";
import { z } from "zod";
import * as batchController from "../controllers/batchController.js";
import { authenticate } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.get(
  "/orders/:orderId/traceability",
  authenticate,
  asyncHandler(batchController.traceOrder),
);

const admin = Router();
admin.get("/batches", asyncHandler(batchController.getAdminBatches));
admin.get("/quality-reports", asyncHandler(batchController.getAdminReports));
admin.post(
  "/quality-reports/:reportId/verify",
  validateBody(z.object({ reviewNote: z.string().trim().max(1000).optional() }).strict()),
  asyncHandler(batchController.verifyReport),
);
admin.post(
  "/quality-reports/:reportId/reject",
  validateBody(z.object({ reviewNote: z.string().trim().min(1).max(1000) }).strict()),
  asyncHandler(batchController.rejectReport),
);

export { admin as adminTraceabilityRoutes };
export default router;
