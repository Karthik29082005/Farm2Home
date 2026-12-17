import { Router } from "express";
import { z } from "zod";
import * as batchController from "../controllers/batchController.js";
import * as farmerController from "../controllers/farmerController.js";
import * as orderController from "../controllers/orderController.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();
const farmSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).optional(),
    address: z
      .object({
        line1: z.string().trim().min(1).max(160),
        city: z.string().trim().min(1).max(80),
        state: z.string().trim().min(1).max(80),
        postalCode: z.string().trim().min(1).max(16),
      })
      .strict(),
    location: z.object({
      type: z.literal("Point"),
      coordinates: z.tuple([
        z.number().min(-180).max(180),
        z.number().min(-90).max(90),
      ]),
    }),
    cowCount: z.number().int().min(0).max(100000),
    buffaloCount: z.number().int().min(0).max(100000),
  })
  .strict();
const productCreateSchema = z
  .object({
    milkType: z.enum(["cow", "buffalo"]),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).optional(),
    pricePaise: z.number().int().positive(),
    dailyQuantityLitres: z.number().positive().max(100000),
    isAvailable: z.boolean().optional(),
  })
  .strict();
const productPatchSchema = z
  .object({
    milkType: z.enum(["cow", "buffalo"]).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    pricePaise: z.number().int().positive().optional(),
    dailyQuantityLitres: z.number().positive().max(100000).optional(),
    isAvailable: z.boolean().optional(),
  })
  .strict()
  .refine((product) => Object.keys(product).length > 0);
const batchCreateSchema = z
  .object({
    batchId: z.string().trim().min(1).max(80),
    productId: z.string().regex(/^[a-f\d]{24}$/i),
    milkType: z.enum(["cow", "buffalo"]),
    collectedAt: z.coerce.date().refine((value) => value <= new Date(), "Collection date cannot be in the future"),
    producedLitres: z.number().positive().max(100000),
    handlingInformation: z.string().trim().max(2000).optional(),
  })
  .strict();
const batchPatchSchema = z
  .object({
    collectedAt: z
      .coerce
      .date()
      .refine((value) => value <= new Date(), "Collection date cannot be in the future")
      .optional(),
    handlingInformation: z.string().trim().max(2000).optional(),
  })
  .strict()
  .refine((fields) => Object.keys(fields).length > 0);
const qualityReportSchema = z
  .object({
    testedAt: z.coerce.date().refine((value) => value <= new Date(), "Test date cannot be in the future"),
    testDetails: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(120),
            value: z.string().trim().min(1).max(240),
            unit: z.string().trim().max(40).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(50),
    source: z.string().trim().max(300).optional(),
  })
  .strict();

router.use(authenticate, requireRole("farmer"));
router.get("/me", asyncHandler(farmerController.getOverview));
router.patch(
  "/me",
  validateBody(
    z
      .object({
        name: z.string().trim().min(1).max(120).optional(),
        phone: z.string().trim().min(7).max(24).optional(),
      })
      .strict()
      .refine((fields) => Object.keys(fields).length > 0),
  ),
  asyncHandler(farmerController.patchProfile),
);
router.get("/me/sales", asyncHandler(farmerController.sales));
router.get("/me/orders", asyncHandler(orderController.listFarmerOrders));
router.patch(
  "/me/orders/:orderId/status",
  validateBody(
    z
      .object({
        status: z.enum(["Accepted", "Preparing", "ReadyForPickup", "Rejected"]),
        note: z.string().trim().max(500).optional(),
      })
      .strict(),
  ),
  asyncHandler(orderController.transitionFarmerOrder),
);
router.get("/me/products", asyncHandler(farmerController.getProducts));
router.post(
  "/me/products",
  validateBody(productCreateSchema),
  asyncHandler(farmerController.postProduct),
);
router.patch(
  "/me/products/:productId",
  validateBody(productPatchSchema),
  asyncHandler(farmerController.patchProduct),
);
router.delete(
  "/me/products/:productId",
  asyncHandler(farmerController.deleteProduct),
);
router.get("/me/batches", asyncHandler(batchController.listMine));
router.post(
  "/me/batches",
  validateBody(batchCreateSchema),
  asyncHandler(batchController.createMine),
);
router.patch(
  "/me/batches/:batchId",
  validateBody(batchPatchSchema),
  asyncHandler(batchController.updateMine),
);
router.post(
  "/me/batches/:batchId/quality-reports",
  validateBody(qualityReportSchema),
  asyncHandler(batchController.submitReport),
);

const farms = Router();
farms.get(
  "/me",
  authenticate,
  requireRole("farmer"),
  asyncHandler(farmerController.getFarm),
);
farms.put(
  "/me",
  authenticate,
  requireRole("farmer"),
  validateBody(farmSchema),
  asyncHandler(farmerController.putFarm),
);

export { farms as farmerFarmRoutes };
export default router;
