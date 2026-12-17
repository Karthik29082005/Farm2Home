import mongoose from "mongoose";

const subscriptionDeliverySchema = new mongoose.Schema(
  {
    subscription: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Subscription",
      required: true,
    },
    scheduledFor: { type: Date, required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
    outcome: { type: String, enum: ["generated", "skipped", "failed"], required: true },
    reason: { type: String, maxlength: 500 },
  },
  { timestamps: true, strict: "throw" },
);

subscriptionDeliverySchema.index(
  { subscription: 1, scheduledFor: 1 },
  { unique: true },
);

export default mongoose.model("SubscriptionDelivery", subscriptionDeliverySchema);
