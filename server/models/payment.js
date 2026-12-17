import mongoose from "mongoose";
import { PAYMENT_STATUSES } from "./enums.js";

const paymentSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    provider: { type: String, enum: ["razorpay", "cod"], required: true },
    amountPaise: { type: Number, required: true, min: 0, validate: Number.isInteger },
    status: { type: String, enum: PAYMENT_STATUSES, default: "pending", index: true },
    providerOrderId: { type: String, sparse: true, unique: true },
    providerOrderLeaseUntil: { type: Date },
    providerPaymentId: { type: String, sparse: true, unique: true },
    idempotencyKey: { type: String, sparse: true, unique: true },
    verifiedAt: Date,
    failureCode: { type: String, maxlength: 120 },
    failureDescription: { type: String, maxlength: 500 },
    events: [
      {
        eventId: { type: String, required: true },
        eventType: { type: String, required: true },
        receivedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true, strict: "throw" },
);

export default mongoose.model("Payment", paymentSchema);
