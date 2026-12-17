import mongoose from "mongoose";

const cartSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    items: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
        quantityLitres: { type: Number, required: true, min: 0.1 },
      },
    ],
  },
  { timestamps: true, strict: "throw" },
);

export default mongoose.model("Cart", cartSchema);
