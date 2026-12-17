import mongoose from "mongoose";
import { ORDER_STATUSES, PAYMENT_STATUSES } from "./enums.js";

const orderLineSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    productName: { type: String, required: true, trim: true },
    milkType: { type: String, enum: ["cow", "buffalo"], required: true },
    quantityLitres: { type: Number, required: true, min: 0.1 },
    unitPricePaise: { type: Number, required: true, min: 1, validate: Number.isInteger },
    lineTotalPaise: { type: Number, required: true, min: 1, validate: Number.isInteger },
    batchAllocations: [
      {
        batch: { type: mongoose.Schema.Types.ObjectId, ref: "MilkBatch", required: true },
        quantityLitres: { type: Number, required: true, min: 0.1 },
      },
    ],
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    subscription: { type: mongoose.Schema.Types.ObjectId, ref: "Subscription" },
    deliveryAddress: {
      recipientName: { type: String, required: true, maxlength: 100 },
      phone: { type: String, required: true, maxlength: 24 },
      line1: { type: String, required: true, maxlength: 160 },
      line2: { type: String, maxlength: 160 },
      city: { type: String, required: true, maxlength: 80 },
      state: { type: String, required: true, maxlength: 80 },
      postalCode: { type: String, required: true, maxlength: 16 },
    },
    items: { type: [orderLineSchema], required: true, validate: (items) => items.length > 0 },
    subtotalPaise: { type: Number, required: true, min: 0, validate: Number.isInteger },
    deliveryFeePaise: { type: Number, default: 0, min: 0, validate: Number.isInteger },
    totalPaise: { type: Number, required: true, min: 0, validate: Number.isInteger },
    status: { type: String, enum: ORDER_STATUSES, default: "Pending", index: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "pending", index: true },
    paymentMethod: { type: String, enum: ["razorpay", "cod"], required: true },
    reservationExpiresAt: { type: Date, index: true },
    reservationReleasedAt: Date,
    statusHistory: [
      {
        status: { type: String, enum: ORDER_STATUSES, required: true },
        changedAt: { type: Date, default: Date.now },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        note: { type: String, maxlength: 500 },
      },
    ],
  },
  { timestamps: true, strict: "throw" },
);

orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ farmer: 1, status: 1, createdAt: -1 });

export default mongoose.model("Order", orderSchema);
