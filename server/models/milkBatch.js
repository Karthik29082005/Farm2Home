import mongoose from "mongoose";
import { MILK_TYPES } from "./enums.js";

const milkBatchSchema = new mongoose.Schema(
  {
    batchId: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    farm: { type: mongoose.Schema.Types.ObjectId, ref: "Farm", required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    milkType: { type: String, enum: MILK_TYPES, required: true },
    collectedAt: { type: Date, required: true, index: true },
    producedLitres: { type: Number, required: true, min: 0.01 },
    availableLitres: { type: Number, required: true, min: 0 },
    reservedLitres: { type: Number, default: 0, min: 0 },
    soldLitres: { type: Number, default: 0, min: 0 },
    handlingInformation: { type: String, trim: true, maxlength: 2000 },
    qualityReports: [{ type: mongoose.Schema.Types.ObjectId, ref: "QualityReport" }],
  },
  { timestamps: true, strict: "throw" },
);

milkBatchSchema.index({ farmer: 1, collectedAt: -1 });

export default mongoose.model("MilkBatch", milkBatchSchema);
