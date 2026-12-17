import mongoose from "mongoose";
import { Delivery, Farm, LocationUpdate, Order, User } from "../models/index.js";
import { HttpError } from "../utils/httpError.js";
import { withTransaction } from "./transaction.js";

const DELIVERY_TRANSITIONS = {
  assigned: "accepted",
  accepted: "pickedUp",
  pickedUp: "inTransit",
  inTransit: "delivered",
};
const ACTIVE_LOCATION_STATUSES = ["accepted", "pickedUp", "inTransit"];

function requireObjectId(value, label) {
  if (!mongoose.isValidObjectId(value)) throw new HttpError(400, `${label} is invalid`);
}

export async function listPartnerDeliveries(partnerId) {
  const deliveries = await Delivery.find({ partner: partnerId }).sort({ createdAt: -1 }).lean();
  const orders = await Order.find({ _id: { $in: deliveries.map((delivery) => delivery.order) } })
    .select("customer items totalPaise status createdAt deliveryAddress")
    .populate("customer", "name email phone")
    .lean();
  const byId = new Map(orders.map((order) => [order._id.toString(), order]));
  return deliveries.map((delivery) => ({ ...delivery, order: byId.get(delivery.order.toString()) ?? null }));
}

export async function transitionPartnerDelivery(partnerId, deliveryId, nextStatus) {
  requireObjectId(deliveryId, "Delivery ID");
  return withTransaction(async (session) => {
    const delivery = await Delivery.findOne({ _id: deliveryId, partner: partnerId }).session(session);
    if (!delivery) throw new HttpError(404, "Delivery was not found");
    if (DELIVERY_TRANSITIONS[delivery.status] !== nextStatus) {
      throw new HttpError(409, `Delivery cannot transition from ${delivery.status} to ${nextStatus}`);
    }
    const order = await Order.findById(delivery.order).session(session);
    if (!order) throw new HttpError(404, "Order was not found");
    const now = new Date();
    delivery.status = nextStatus;
    if (nextStatus === "accepted") delivery.acceptedAt = now;
    if (nextStatus === "pickedUp") delivery.pickedUpAt = now;
    if (nextStatus === "inTransit") delivery.startedAt = now;
    if (nextStatus === "delivered") delivery.deliveredAt = now;
    if (nextStatus === "pickedUp") order.status = "PickedUp";
    if (nextStatus === "inTransit") order.status = "OutForDelivery";
    if (nextStatus === "delivered") order.status = "Delivered";
    if (["PickedUp", "OutForDelivery", "Delivered"].includes(order.status)) {
      order.statusHistory.push({ status: order.status, changedBy: partnerId, note: "Delivery status updated" });
      await order.save({ session });
    }
    await delivery.save({ session });
    return delivery;
  });
}

export async function recordPartnerLocation(partnerId, deliveryId, fields) {
  requireObjectId(deliveryId, "Delivery ID");
  return withTransaction(async (session) => {
    const now = new Date();
    const delivery = await Delivery.findOneAndUpdate(
      {
        _id: deliveryId,
        partner: partnerId,
        status: { $in: ACTIVE_LOCATION_STATUSES },
        $or: [{ lastLocationAt: null }, { lastLocationAt: { $lte: new Date(now.getTime() - 5000) } }],
      },
      { $set: { lastLocationAt: now } },
      { new: true, session, select: "order" },
    );
    if (!delivery) {
      const activeDelivery = await Delivery.exists({
        _id: deliveryId,
        partner: partnerId,
        status: { $in: ACTIVE_LOCATION_STATUSES },
      }).session(session);
      if (!activeDelivery) throw new HttpError(409, "Location can only be shared during an active delivery");
      throw new HttpError(429, "Please wait before sending another location update");
    }
    const [update] = await LocationUpdate.create([{
      delivery: delivery._id,
      order: delivery.order,
      partner: partnerId,
      location: { type: "Point", coordinates: [fields.longitude, fields.latitude] },
      ...(fields.accuracyMetres !== undefined ? { accuracyMetres: fields.accuracyMetres } : {}),
      recordedAt: now,
    }], { session });
    return { coordinates: update.location.coordinates, recordedAt: update.recordedAt, accuracyMetres: update.accuracyMetres };
  });
}

export async function getCustomerDeliveryTracking(customerId, orderId) {
  requireObjectId(orderId, "Order ID");
  const order = await Order.findOne({ _id: orderId, customer: customerId }).select("_id");
  if (!order) throw new HttpError(404, "Order was not found");
  const delivery = await Delivery.findOne({ order: order._id }).select(
    "status assignedAt acceptedAt pickedUpAt startedAt deliveredAt",
  ).lean();
  if (!delivery) return null;
  let location = null;
  if (ACTIVE_LOCATION_STATUSES.includes(delivery.status)) {
    const latest = await LocationUpdate.findOne({ delivery: delivery._id })
      .sort({ recordedAt: -1 })
      .select("location accuracyMetres recordedAt")
      .lean();
    if (latest) location = latest;
  }
  return { ...delivery, location };
}

export async function listAdminDeliveryAssignments() {
  const [assignmentRecords, partners] = await Promise.all([
    Delivery.find()
      .select("order partner status assignedAt acceptedAt pickedUpAt startedAt deliveredAt")
      .sort({ createdAt: -1 })
      .populate("partner", "name email status")
      .lean(),
    User.find({ role: "delivery", status: "active" }).select("name email status").sort({ name: 1 }).lean(),
  ]);
  const [orders] = await Promise.all([
    Order.find({
      $or: [
        { status: "ReadyForPickup" },
        { _id: { $in: assignmentRecords.map((delivery) => delivery.order) } },
      ],
    })
      .select("customer farmer items totalPaise status createdAt deliveryAddress")
      .sort({ createdAt: 1 })
      .populate("customer", "name email phone"),
  ]);
  const deliveryByOrder = new Map(assignmentRecords.map((delivery) => [delivery.order.toString(), delivery]));
  return {
    orders: orders.filter((order) => order.status === "ReadyForPickup" || deliveryByOrder.has(order._id.toString())).map((order) => ({
      id: order._id,
      status: order.status,
      customer: order.customer,
      items: order.items.map(({ productName, milkType, quantityLitres }) => ({ productName, milkType, quantityLitres })),
      totalPaise: order.totalPaise,
      createdAt: order.createdAt,
      deliveryAddress: order.deliveryAddress,
      delivery: deliveryByOrder.get(order._id.toString()) ?? null,
    })),
    deliveryPartners: partners,
  };
}

export async function assignDelivery(orderId, partnerId) {
  requireObjectId(orderId, "Order ID");
  requireObjectId(partnerId, "Delivery partner ID");
  return withTransaction(async (session) => {
    const [order, partner] = await Promise.all([
      Order.findOne({ _id: orderId, status: "ReadyForPickup" }).session(session),
      User.findOne({ _id: partnerId, role: "delivery", status: "active" }).select("_id").session(session),
    ]);
    if (!order) throw new HttpError(409, "Order is not eligible for delivery assignment");
    if (!partner) throw new HttpError(404, "Active delivery partner was not found");
    if (await Delivery.exists({ order: order._id }).session(session)) {
      throw new HttpError(409, "This order already has a delivery assignment");
    }
    const farm = await Farm.findOne({ farmer: order.farmer }).select("name address").session(session);
    if (!farm) throw new HttpError(409, "Pickup farm details are unavailable");
    const [delivery] = await Delivery.create([
      {
        order: order._id,
        partner: partner._id,
        status: "assigned",
        assignedAt: new Date(),
        pickupAddress: {
          name: farm.name,
          ...farm.toObject().address,
        },
        dropoffAddress: { ...order.toObject().deliveryAddress },
      },
    ], { session });
    return delivery;
  });
}
