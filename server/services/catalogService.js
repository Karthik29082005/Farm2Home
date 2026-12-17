import mongoose from "mongoose";
import { Farm, Product, User } from "../models/index.js";
import { HttpError } from "../utils/httpError.js";

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function publicFarmIds({ city, longitude, latitude, radiusKm }) {
  const filter = { verificationStatus: "approved" };
  if (city) {
    filter["address.city"] = new RegExp(`^${escapeRegex(city)}$`, "i");
  }
  if (longitude !== undefined && latitude !== undefined) {
    filter.location = {
      $near: {
        $geometry: {
          type: "Point",
          coordinates: [longitude, latitude],
        },
        $maxDistance: radiusKm * 1000,
      },
    };
  }
  return Farm.find(filter).distinct("_id");
}

export async function listPublicProducts(params) {
  const [farmIds, activeFarmers] = await Promise.all([
    publicFarmIds(params),
    User.find({ role: "farmer", status: "active" }).distinct("_id"),
  ]);
  const filter = {
    farm: { $in: farmIds },
    farmer: { $in: activeFarmers },
    isAvailable: true,
    availableQuantityLitres: { $gt: 0 },
  };
  if (params.milkType) filter.milkType = params.milkType;
  if (params.minPricePaise !== undefined || params.maxPricePaise !== undefined) {
    filter.pricePaise = {};
    if (params.minPricePaise !== undefined) filter.pricePaise.$gte = params.minPricePaise;
    if (params.maxPricePaise !== undefined) filter.pricePaise.$lte = params.maxPricePaise;
  }
  if (params.q) {
    const expression = new RegExp(escapeRegex(params.q), "i");
    const matchingFarmers = await User.find({
      role: "farmer",
      status: "active",
      name: expression,
    }).distinct("_id");
    filter.$or = [
      { name: expression },
      { description: expression },
      { farmer: { $in: matchingFarmers } },
    ];
  }

  const sort =
    params.sort === "price-low"
      ? { pricePaise: 1, _id: 1 }
      : params.sort === "price-high"
        ? { pricePaise: -1, _id: 1 }
        : { createdAt: -1, _id: 1 };
  const skip = (params.page - 1) * params.limit;
  const [products, total] = await Promise.all([
    Product.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(params.limit)
      .populate("farmer", "name")
      .populate("farm", "name address.city location verificationStatus"),
    Product.countDocuments(filter),
  ]);
  return {
    products,
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      pages: Math.ceil(total / params.limit),
    },
  };
}

async function findPublicProduct(productId) {
  if (!mongoose.isValidObjectId(productId)) {
    throw new HttpError(400, "Product ID is invalid");
  }
  const product = await Product.findOne({
    _id: productId,
    isAvailable: true,
    availableQuantityLitres: { $gt: 0 },
  })
    .populate({
      path: "farm",
      match: { verificationStatus: "approved" },
      select: "name description address location cowCount buffaloCount verificationStatus",
    })
    .populate({ path: "farmer", match: { role: "farmer", status: "active" }, select: "name" });
  if (!product || !product.farm || !product.farmer) {
    throw new HttpError(404, "Product was not found");
  }
  return product;
}

export async function getPublicProduct(productId) {
  return findPublicProduct(productId);
}

export async function listPublicFarmers({ q, city, longitude, latitude, radiusKm }) {
  const farmIds = await publicFarmIds({ city, longitude, latitude, radiusKm });
  const filter = {
    _id: { $in: farmIds },
    farmer: { $in: await User.find({ role: "farmer", status: "active" }).distinct("_id") },
  };
  if (q) {
    const expression = new RegExp(escapeRegex(q), "i");
    const matchingFarmers = await User.find({
      role: "farmer",
      status: "active",
      name: expression,
    }).distinct("_id");
    filter.$or = [{ name: expression }, { farmer: { $in: matchingFarmers } }];
  }
  const farms = await Farm.find(filter)
    .sort({ name: 1 })
    .populate("farmer", "name");
  return farms;
}

export async function getPublicFarm(farmId) {
  if (!mongoose.isValidObjectId(farmId)) {
    throw new HttpError(400, "Farm ID is invalid");
  }
  const farm = await Farm.findOne({
    _id: farmId,
    verificationStatus: "approved",
  }).populate({
    path: "farmer",
    match: { role: "farmer", status: "active" },
    select: "name",
  });
  if (!farm || !farm.farmer) {
    throw new HttpError(404, "Farm was not found");
  }
  return farm;
}

export async function getPublicFarmer(farmerId) {
  if (!mongoose.isValidObjectId(farmerId)) {
    throw new HttpError(400, "Farmer ID is invalid");
  }
  const farm = await Farm.findOne({
    farmer: farmerId,
    verificationStatus: "approved",
  }).populate({
    path: "farmer",
    match: { role: "farmer", status: "active" },
    select: "name",
  });
  if (!farm || !farm.farmer) {
    throw new HttpError(404, "Farmer was not found");
  }
  const products = await Product.find({
    farmer: farmerId,
    farm: farm._id,
    isAvailable: true,
    availableQuantityLitres: { $gt: 0 },
  }).sort({ milkType: 1, name: 1 });
  return { farm, products };
}
