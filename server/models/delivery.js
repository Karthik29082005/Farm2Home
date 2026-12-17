import mongoose from "mongoose";
import { DELIVERY_STATUSES } from "./enums.js";

const deliverySchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, unique: true },
    partner: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    status: { type: String, enum: DELIVERY_STATUSES, default: "assigned", index: true },
    assignedAt: Date,
    acceptedAt: Date,
    pickedUpAt: Date,
    startedAt: Date,
    deliveredAt: Date,
    lastLocationAt: Date,
    pickupAddress: { type: mongoose.Schema.Types.Mixed, required: true },
    dropoffAddress: { type: mongoose.Schema.Types.Mixed, required: true },
    rejectionReason: { type: String, maxlength: 500 },
  },
  { timestamps: true, strict: "throw" },
);

deliverySchema.index({ partner: 1, status: 1, createdAt: -1 });

export default mongoose.model("Delivery", deliverySchema);
