import { Router } from "express";
import { z } from "zod";
import * as catalogController from "../controllers/catalogController.js";
import { validateQuery } from "../middleware/validateQuery.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();
const locationQuery = {
  longitude: z.coerce.number().min(-180).max(180).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  radiusKm: z.coerce.number().positive().max(500).default(25),
};
const productQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(80).optional(),
    milkType: z.enum(["cow", "buffalo"]).optional(),
    minPricePaise: z.coerce.number().int().min(0).optional(),
    maxPricePaise: z.coerce.number().int().min(0).optional(),
    city: z.string().trim().min(1).max(80).optional(),
    ...locationQuery,
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(12),
    sort: z.enum(["newest", "price-low", "price-high"]).default("newest"),
  })
  .strict()
  .refine(
    ({ minPricePaise, maxPricePaise }) =>
      minPricePaise === undefined ||
      maxPricePaise === undefined ||
      minPricePaise <= maxPricePaise,
    "Minimum price cannot exceed maximum price",
  )
  .refine(
    ({ longitude, latitude }) =>
      (longitude === undefined && latitude === undefined) ||
      (longitude !== undefined && latitude !== undefined),
    "Longitude and latitude must be provided together",
  );
const farmerQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(80).optional(),
    city: z.string().trim().min(1).max(80).optional(),
    ...locationQuery,
  })
  .strict()
  .refine(
    ({ longitude, latitude }) =>
      (longitude === undefined && latitude === undefined) ||
      (longitude !== undefined && latitude !== undefined),
    "Longitude and latitude must be provided together",
  );

router.get("/products", validateQuery(productQuerySchema), asyncHandler(catalogController.getProducts));
router.get("/products/:productId", asyncHandler(catalogController.getProduct));
router.get("/farmers", validateQuery(farmerQuerySchema), asyncHandler(catalogController.getFarmers));
router.get("/farmers/:farmerId", asyncHandler(catalogController.getFarmer));
router.get("/farms/:farmId", asyncHandler(catalogController.getFarm));

export default router;
