import { Farm, MilkBatch, Product } from "../models/index.js";
import { HttpError } from "../utils/httpError.js";

export async function listFarmerProducts(farmerId) {
  return Product.find({ farmer: farmerId }).sort({ createdAt: -1 });
}

export async function createFarmerProduct(farmerId, fields) {
  const farm = await Farm.findOne({ farmer: farmerId });
  if (!farm) {
    throw new HttpError(409, "Create a farm profile before listing products");
  }

  return Product.create({
    ...fields,
    farmer: farmerId,
    farm: farm._id,
    // Physical stock is populated only by recorded milk batches.
    availableQuantityLitres: 0,
  });
}

export async function updateFarmerProduct(farmerId, productId, fields) {
  const current = await Product.findOne({ _id: productId, farmer: farmerId });
  if (!current) {
    throw new HttpError(404, "Product was not found");
  }
  if (fields.milkType && fields.milkType !== current.milkType) {
    const hasBatches = await MilkBatch.exists({ product: current._id });
    if (hasBatches) {
      throw new HttpError(409, "Milk type cannot change after batches have been recorded");
    }
  }
  if (
    fields.dailyQuantityLitres !== undefined &&
    fields.dailyQuantityLitres < current.availableQuantityLitres
  ) {
    throw new HttpError(409, "Daily quantity cannot be lower than current available batch stock");
  }

  const product = await Product.findOneAndUpdate(
    { _id: productId, farmer: farmerId },
    { $set: fields },
    { new: true, runValidators: true },
  );
  if (!product) {
    throw new HttpError(404, "Product was not found");
  }
  return product;
}

export async function deactivateFarmerProduct(farmerId, productId) {
  const product = await Product.findOneAndUpdate(
    { _id: productId, farmer: farmerId },
    { $set: { isAvailable: false } },
    { new: true },
  );
  if (!product) {
    throw new HttpError(404, "Product was not found");
  }
  return product;
}
