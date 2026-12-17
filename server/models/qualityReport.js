import mongoose from "mongoose";
import { QUALITY_STATUSES } from "./enums.js";

const qualityReportSchema = new mongoose.Schema(
  {
    batch: { type: mongoose.Schema.Types.ObjectId, ref: "MilkBatch", required: true, index: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    testedAt: { type: Date, required: true },
    testDetails: {
      type: [
        new mongoose.Schema(
          {
            name: { type: String, required: true, trim: true, maxlength: 120 },
            value: { type: String, required: true, trim: true, maxlength: 240 },
            unit: { type: String, trim: true, maxlength: 40 },
          },
          { _id: false },
        ),
      ],
      required: true,
      validate: (details) => details.length > 0,
    },
    source: { type: String, trim: true, maxlength: 300 },
    status: { type: String, enum: QUALITY_STATUSES, default: "submitted", index: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date,
    reviewNote: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: true, strict: "throw" },
);

export default mongoose.model("QualityReport", qualityReportSchema);
