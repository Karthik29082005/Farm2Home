import { Farm, Product, User } from "../models/index.js";
import { HttpError } from "../utils/httpError.js";

export async function listFarmers() {
  return Farm.find()
    .sort({ createdAt: -1 })
    .populate("farmer", "name email phone status");
}

export async function reviewFarmer(farmerId, reviewerId, decision, reviewNote) {
  const farmer = await User.exists({ _id: farmerId, role: "farmer" });
  if (!farmer) {
    throw new HttpError(404, "Farmer account was not found");
  }
  const farm = await Farm.findOneAndUpdate(
    { farmer: farmerId },
    {
      $set: {
        verificationStatus: decision,
        reviewedBy: reviewerId,
        reviewedAt: new Date(),
        reviewNote,
      },
    },
    { new: true, runValidators: true },
  );
  if (!farm) {
    throw new HttpError(404, "Farm profile was not found");
  }
  return farm;
}

export async function listProducts() {
  return Product.find()
    .sort({ createdAt: -1 })
    .populate("farmer", "name email")
    .populate("farm", "name verificationStatus");
}

export async function setProductAvailability(productId, isAvailable) {
  const product = await Product.findByIdAndUpdate(
    productId,
    { $set: { isAvailable } },
    { new: true, runValidators: true },
  );
  if (!product) {
    throw new HttpError(404, "Product was not found");
  }
  return product;
}
