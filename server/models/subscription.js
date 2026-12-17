import mongoose from "mongoose";
import { MILK_TYPES, SUBSCRIPTION_STATUSES } from "./enums.js";

const subscriptionSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    milkType: { type: String, enum: MILK_TYPES, required: true },
    cadence: { type: String, enum: ["daily", "weekly"], required: true },
    quantityLitres: { type: Number, required: true, min: 0.1 },
    startDate: { type: Date, required: true },
    timezone: { type: String, required: true, maxlength: 80 },
    nextRunAt: { type: Date, required: true, index: true },
    deliveryAddress: {
      recipientName: { type: String, required: true, maxlength: 100 },
      phone: { type: String, required: true, maxlength: 24 },
      line1: { type: String, required: true, maxlength: 160 },
      city: { type: String, required: true, maxlength: 80 },
      state: { type: String, required: true, maxlength: 80 },
      postalCode: { type: String, required: true, maxlength: 16 },
    },
    pricePaiseAtCreation: { type: Number, required: true, min: 1, validate: Number.isInteger },
    status: { type: String, enum: SUBSCRIPTION_STATUSES, default: "active", index: true },
    pausedAt: Date,
    cancelledAt: Date,
  },
  { timestamps: true, strict: "throw" },
);

subscriptionSchema.index({ status: 1, nextRunAt: 1 });

export default mongoose.model("Subscription", subscriptionSchema);
