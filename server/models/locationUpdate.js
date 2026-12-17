import mongoose from "mongoose";

const locationUpdateSchema = new mongoose.Schema(
  {
    delivery: { type: mongoose.Schema.Types.ObjectId, ref: "Delivery", required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
    partner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    location: {
      type: { type: String, enum: ["Point"], required: true, default: "Point" },
      coordinates: {
        type: [Number],
        required: true,
        validate: (coordinates) =>
          coordinates.length === 2 &&
          coordinates[0] >= -180 &&
          coordinates[0] <= 180 &&
          coordinates[1] >= -90 &&
          coordinates[1] <= 90,
      },
    },
    accuracyMetres: { type: Number, min: 0, max: 10000 },
    recordedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true, strict: "throw" },
);

locationUpdateSchema.index({ location: "2dsphere" });
locationUpdateSchema.index({ createdAt: 1 }, { expireAfterSeconds: 86400 });
locationUpdateSchema.index({ delivery: 1, createdAt: -1 });

export default mongoose.model("LocationUpdate", locationUpdateSchema);
