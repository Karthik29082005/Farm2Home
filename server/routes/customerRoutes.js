import { Router } from "express";
import { z } from "zod";
import * as orderController from "../controllers/orderController.js";
import * as deliveryController from "../controllers/deliveryController.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const quantitySchema = z
  .object({ quantityLitres: z.number().min(0.1).max(100000) })
  .strict();

router.use(authenticate, requireRole("customer"));
router.get("/cart", asyncHandler(orderController.getCart));
router.post(
  "/cart/items",
  validateBody(
    z
      .object({
        productId: objectId,
        quantityLitres: z.number().min(0.1).max(100000),
      })
      .strict(),
  ),
  asyncHandler(orderController.addCartItem),
);
router.patch(
  "/cart/items/:productId",
  validateBody(quantitySchema),
  asyncHandler(orderController.setCartItem),
);
router.delete("/cart/items/:productId", asyncHandler(orderController.removeCartItem));
router.delete("/cart", asyncHandler(orderController.clearCart));
router.post(
  "/orders",
  validateBody(
    z
      .object({
        addressId: objectId,
        paymentMethod: z.enum(["razorpay", "cod"]),
      })
      .strict(),
  ),
  asyncHandler(orderController.checkout),
);
router.get("/orders", asyncHandler(orderController.listCustomerOrders));
router.get("/orders/:orderId", asyncHandler(orderController.getCustomerOrder));
router.get("/orders/:orderId/delivery", asyncHandler(deliveryController.customerTracking));
router.post("/orders/:orderId/cancel", asyncHandler(orderController.cancelOrder));
router.post(
  "/orders/:orderId/payment",
  asyncHandler(orderController.createPaymentOrder),
);
router.post(
  "/orders/:orderId/payment/verify",
  validateBody(z.object({
    razorpay_order_id: z.string().min(1).max(100),
    razorpay_payment_id: z.string().min(1).max(100),
    razorpay_signature: z.string().regex(/^[a-f\d]{64}$/i),
  }).strict()),
  asyncHandler(orderController.verifyPayment),
);
router.post(
  "/orders/:orderId/payment/failure",
  validateBody(z.object({ razorpay_payment_id: z.string().min(1).max(100) }).strict()),
  asyncHandler(orderController.reportPaymentFailure),
);

export default router;
