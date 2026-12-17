import mongoose from "mongoose";

const complaintSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    category: {
      type: String,
      enum: ["quality", "delivery", "payment", "other"],
      required: true,
    },
    description: { type: String, required: true, trim: true, maxlength: 3000 },
    status: {
      type: String,
      enum: ["open", "inReview", "resolved", "rejected"],
      default: "open",
      index: true,
    },
    resolution: { type: String, maxlength: 2000 },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    resolvedAt: Date,
  },
  { timestamps: true, strict: "throw" },
);

export default mongoose.model("Complaint", complaintSchema);
