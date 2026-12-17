import mongoose from "mongoose";
import {
  Farm,
  MilkBatch,
  Order,
  Product,
  QualityReport,
} from "../models/index.js";
import { withTransaction } from "./transaction.js";
import { HttpError } from "../utils/httpError.js";

export async function listFarmerBatches(farmerId) {
  return MilkBatch.find({ farmer: farmerId })
    .sort({ collectedAt: -1 })
    .populate("product", "name milkType")
    .populate({
      path: "qualityReports",
      select: "testedAt testDetails source status reviewedAt reviewNote",
      options: { sort: { testedAt: -1 } },
    });
}

export async function createFarmerBatch(farmerId, fields) {
  return withTransaction(async (session) => {
    const product = await Product.findOne({
      _id: fields.productId,
      farmer: farmerId,
    }).session(session);
    if (!product) {
      throw new HttpError(404, "Product was not found");
    }
    if (product.milkType !== fields.milkType) {
      throw new HttpError(400, "Batch milk type must match its product");
    }
    const farm = await Farm.findOne({ _id: product.farm, farmer: farmerId }).session(session);
    if (!farm) {
      throw new HttpError(409, "A matching farmer-owned farm is required");
    }

    const batch = await MilkBatch.create(
      [
        {
          batchId: fields.batchId,
          farmer: farmerId,
          farm: farm._id,
          product: product._id,
          milkType: fields.milkType,
          collectedAt: fields.collectedAt,
          producedLitres: fields.producedLitres,
          availableLitres: fields.producedLitres,
          handlingInformation: fields.handlingInformation,
        },
      ],
      { session },
    );

    const priorBatches = await MilkBatch.countDocuments({
      product: product._id,
      _id: { $ne: batch[0]._id },
    }).session(session);
    const stockUpdate =
      priorBatches === 0
        ? { $set: { availableQuantityLitres: fields.producedLitres } }
        : { $inc: { availableQuantityLitres: fields.producedLitres } };
    await Product.updateOne({ _id: product._id, farmer: farmerId }, stockUpdate, { session });
    return batch[0];
  });
}

export async function updateFarmerBatch(farmerId, batchId, fields) {
  if (!mongoose.isValidObjectId(batchId)) {
    throw new HttpError(400, "Batch ID is invalid");
  }
  const batch = await MilkBatch.findOneAndUpdate(
    { _id: batchId, farmer: farmerId },
    { $set: fields },
    { new: true, runValidators: true },
  );
  if (!batch) {
    throw new HttpError(404, "Batch was not found");
  }
  return batch;
}

export async function listAdminBatches() {
  return MilkBatch.find()
    .sort({ collectedAt: -1 })
    .populate("farmer", "name email")
    .populate("farm", "name verificationStatus")
    .populate("product", "name milkType");
}

export async function listAdminQualityReports() {
  return QualityReport.find()
    .sort({ createdAt: -1 })
    .populate("farmer", "name email")
    .populate("batch", "batchId milkType collectedAt");
}

export async function submitQualityReport(farmerId, batchId, fields) {
  if (!mongoose.isValidObjectId(batchId)) {
    throw new HttpError(400, "Batch ID is invalid");
  }
  const batch = await MilkBatch.findOne({ _id: batchId, farmer: farmerId });
  if (!batch) {
    throw new HttpError(404, "Batch was not found");
  }
  return withTransaction(async (session) => {
    const [report] = await QualityReport.create(
      [
        {
          batch: batch._id,
          farmer: farmerId,
          testedAt: fields.testedAt,
          testDetails: fields.testDetails,
          source: fields.source,
          status: "submitted",
        },
      ],
      { session },
    );
    await MilkBatch.updateOne(
      { _id: batch._id, farmer: farmerId },
      { $addToSet: { qualityReports: report._id } },
      { session },
    );
    return report;
  });
}

export async function reviewQualityReport(reportId, reviewerId, decision, reviewNote) {
  if (!mongoose.isValidObjectId(reportId)) {
    throw new HttpError(400, "Quality report ID is invalid");
  }
  const report = await QualityReport.findOneAndUpdate(
    { _id: reportId, status: "submitted" },
    {
      $set: {
        status: decision,
        reviewedBy: reviewerId,
        reviewedAt: new Date(),
        reviewNote,
      },
    },
    { new: true, runValidators: true },
  );
  if (!report) {
    throw new HttpError(404, "Unreviewed quality report was not found");
  }
  return report;
}

export async function getOrderTraceability(orderId, viewer) {
  if (!mongoose.isValidObjectId(orderId)) {
    throw new HttpError(400, "Order ID is invalid");
  }
  const order = await Order.findById(orderId);
  if (!order) {
    throw new HttpError(404, "Order was not found");
  }
  const authorized =
    viewer.role === "admin" ||
    (viewer.role === "customer" && order.customer.equals(viewer._id)) ||
    (viewer.role === "farmer" && order.farmer.equals(viewer._id));
  if (!authorized) {
    throw new HttpError(404, "Order was not found");
  }

  const batchIds = order.items.flatMap((item) =>
    item.batchAllocations.map((allocation) => allocation.batch),
  );
  const batches = await MilkBatch.find({ _id: { $in: batchIds } })
    .select("batchId farmer farm product milkType collectedAt handlingInformation qualityReports")
    .populate({
      path: "qualityReports",
      select: "testedAt testDetails source status reviewedAt reviewNote",
    });
  const batchById = new Map(batches.map((batch) => [batch._id.toString(), batch]));
  return {
    orderId: order._id,
    items: order.items.map((item) => ({
      productName: item.productName,
      milkType: item.milkType,
      quantityLitres: item.quantityLitres,
      batches: item.batchAllocations.map((allocation) => ({
        quantityLitres: allocation.quantityLitres,
        batch: batchById.get(allocation.batch.toString()) ?? null,
      })),
    })),
  };
}

