import mongoose from "mongoose";
import { MILK_TYPES } from "./enums.js";

const productSchema = new mongoose.Schema(
  {
    farmer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    farm: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Farm",
      required: true,
      index: true,
    },
    milkType: { type: String, enum: MILK_TYPES, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000 },
    pricePaise: { type: Number, required: true, min: 1, validate: Number.isInteger },
    dailyQuantityLitres: {
      type: Number,
      required: true,
      min: 0,
      max: 100000,
    },
    availableQuantityLitres: { type: Number, default: 0, min: 0 },
    isAvailable: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, strict: "throw" },
);

productSchema.index({ farmer: 1, milkType: 1, isAvailable: 1 });
productSchema.index({ name: "text", description: "text" });

export default mongoose.model("Product", productSchema);
