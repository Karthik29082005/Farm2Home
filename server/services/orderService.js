import mongoose from "mongoose";
import {
  Cart,
  Farm,
  MilkBatch,
  Order,
  Payment,
  Product,
  User,
} from "../models/index.js";
import { HttpError } from "../utils/httpError.js";
import { withTransaction } from "./transaction.js";
import { assertRazorpayTestMode } from "./paymentService.js";

const ORDERABLE_STATUSES = new Set(["Pending", "Confirmed"]);
const FARMER_TRANSITIONS = {
  Confirmed: new Set(["Accepted", "Rejected"]),
  Accepted: new Set(["Preparing"]),
  Preparing: new Set(["ReadyForPickup"]),
};

function requireObjectId(value, label) {
  if (!mongoose.isValidObjectId(value)) {
    throw new HttpError(400, `${label} is invalid`);
  }
}

function addressSnapshot(address) {
  return {
    recipientName: address.recipientName,
    phone: address.phone,
    line1: address.line1,
    ...(address.line2 ? { line2: address.line2 } : {}),
    city: address.city,
    state: address.state,
    postalCode: address.postalCode,
  };
}

async function getOrderableProduct(productId, session) {
  const product = await Product.findOne({
    _id: productId,
    isAvailable: true,
    availableQuantityLitres: { $gt: 0 },
  }).session(session);
  if (!product) {
    throw new HttpError(409, "A cart product is no longer available");
  }

  const [farm, farmer] = await Promise.all([
    Farm.findOne({ _id: product.farm, verificationStatus: "approved" }).session(session),
    User.findOne({ _id: product.farmer, role: "farmer", status: "active" })
      .select("_id")
      .session(session),
  ]);
  if (!farm || !farmer) {
    throw new HttpError(409, "A cart product is no longer available");
  }
  return product;
}

async function reserveBatches(product, quantityLitres, session) {
  const batches = await MilkBatch.find({
    product: product._id,
    farmer: product.farmer,
    availableLitres: { $gt: 0 },
  })
    .sort({ collectedAt: 1, _id: 1 })
    .session(session);
  let remaining = quantityLitres;
  const allocations = [];

  for (const batch of batches) {
    if (remaining <= 0.000001) break;
    const quantity = Math.min(batch.availableLitres, remaining);
    const reserved = await MilkBatch.updateOne(
      { _id: batch._id, availableLitres: { $gte: quantity } },
      {
        $inc: {
          availableLitres: -quantity,
          reservedLitres: quantity,
        },
      },
      { session },
    );
    if (reserved.modifiedCount !== 1) {
      throw new HttpError(409, "Milk batch inventory changed; retry checkout");
    }
    allocations.push({ batch: batch._id, quantityLitres: quantity });
    remaining -= quantity;
  }

  if (remaining > 0.000001) {
    throw new HttpError(409, "There is not enough batch inventory for a cart item");
  }
  return allocations;
}

async function restoreOrderReservation(order, session) {
  for (const item of order.items) {
    const restored = item.batchAllocations.reduce(
      (sum, allocation) => sum + allocation.quantityLitres,
      0,
    );
    for (const allocation of item.batchAllocations) {
      const batch = await MilkBatch.updateOne(
        {
          _id: allocation.batch,
          reservedLitres: { $gte: allocation.quantityLitres },
        },
        {
          $inc: {
            availableLitres: allocation.quantityLitres,
            reservedLitres: -allocation.quantityLitres,
          },
        },
        { session },
      );
      if (batch.modifiedCount !== 1) {
        throw new HttpError(409, "Reserved batch inventory could not be restored");
      }
    }
    const product = await Product.updateOne(
      { _id: item.product },
      { $inc: { availableQuantityLitres: restored } },
      { session },
    );
    if (product.modifiedCount !== 1) {
      throw new HttpError(409, "Product inventory could not be restored");
    }
  }
}

async function getOwnedCartProduct(productId) {
  requireObjectId(productId, "Product ID");
  const product = await Product.findById(productId).select("_id farmer isAvailable availableQuantityLitres dailyQuantityLitres");
  if (!product) {
    throw new HttpError(404, "Product was not found");
  }
  return product;
}

function validateCartQuantity(product, quantityLitres) {
  if (!product.isAvailable || product.availableQuantityLitres <= 0) {
    throw new HttpError(409, "This product is no longer available");
  }
  if (
    quantityLitres > product.availableQuantityLitres ||
    quantityLitres > product.dailyQuantityLitres
  ) {
    throw new HttpError(409, `Only ${Math.min(product.availableQuantityLitres, product.dailyQuantityLitres)} litres are currently available`);
  }
}

export async function getCustomerCart(customerId) {
  const cart = await Cart.findOne({ customer: customerId }).populate({
    path: "items.product",
    select: "farmer name milkType pricePaise availableQuantityLitres dailyQuantityLitres isAvailable",
    populate: { path: "farmer", select: "name" },
  });
  return cart ?? { customer: customerId, items: [] };
}

export async function addCartItem(customerId, productId, quantityLitres) {
  const product = await getOwnedCartProduct(productId);
  return withTransaction(async (session) => {
    let cart = await Cart.findOne({ customer: customerId }).session(session);
    const existingItem = cart?.items.find((entry) => entry.product.equals(productId));
    validateCartQuantity(product, (existingItem?.quantityLitres ?? 0) + quantityLitres);
    if (!cart) {
      [cart] = await Cart.create([{ customer: customerId, items: [] }], { session });
    }
    const item = existingItem;
    if (item) item.quantityLitres += quantityLitres;
    else cart.items.push({ product: productId, quantityLitres });
    await cart.save({ session });
    return cart;
  });
}

export async function setCartItem(customerId, productId, quantityLitres) {
  const product = await getOwnedCartProduct(productId);
  validateCartQuantity(product, quantityLitres);
  const cart = await Cart.findOneAndUpdate(
    { customer: customerId, "items.product": productId },
    { $set: { "items.$.quantityLitres": quantityLitres } },
    { new: true, runValidators: true },
  );
  if (!cart) {
    throw new HttpError(404, "Cart item was not found");
  }
  return cart;
}

export async function removeCartItem(customerId, productId) {
  requireObjectId(productId, "Product ID");
  const cart = await Cart.findOneAndUpdate(
    { customer: customerId, "items.product": productId },
    { $pull: { items: { product: productId } } },
    { new: true },
  );
  if (!cart) {
    throw new HttpError(404, "Cart item was not found");
  }
  return cart;
}

export async function clearCustomerCart(customerId) {
  await Cart.findOneAndUpdate({ customer: customerId }, { $set: { items: [] } });
}

export async function checkoutCustomerCart(customerId, fields) {
  requireObjectId(fields.addressId, "Address ID");
  if (fields.paymentMethod === "razorpay") assertRazorpayTestMode();
  return withTransaction(async (session) => {
    const [customer, cart] = await Promise.all([
      User.findOne({ _id: customerId, role: "customer", status: "active" }).session(session),
      Cart.findOne({ customer: customerId }).session(session),
    ]);
    if (!customer) throw new HttpError(404, "Customer account was not found");
    if (!cart?.items.length) throw new HttpError(409, "Cart is empty");

    const address = customer.addresses.id(fields.addressId);
    if (!address) throw new HttpError(404, "Delivery address was not found");

    const groups = new Map();
    for (const cartItem of cart.items) {
      const product = await getOrderableProduct(cartItem.product, session);
      if (
        cartItem.quantityLitres > product.availableQuantityLitres ||
        cartItem.quantityLitres > product.dailyQuantityLitres
      ) {
        throw new HttpError(409, "A cart quantity exceeds current product availability");
      }
      const stock = await Product.updateOne(
        {
          _id: product._id,
          isAvailable: true,
          availableQuantityLitres: { $gte: cartItem.quantityLitres },
          dailyQuantityLitres: { $gte: cartItem.quantityLitres },
        },
        { $inc: { availableQuantityLitres: -cartItem.quantityLitres } },
        { session },
      );
      if (stock.modifiedCount !== 1) {
        throw new HttpError(409, "Product inventory changed; retry checkout");
      }
      const batchAllocations = await reserveBatches(
        product,
        cartItem.quantityLitres,
        session,
      );
      const lineTotalPaise = Math.round(product.pricePaise * cartItem.quantityLitres);
      const line = {
        product: product._id,
        farmer: product.farmer,
        productName: product.name,
        milkType: product.milkType,
        quantityLitres: cartItem.quantityLitres,
        unitPricePaise: product.pricePaise,
        lineTotalPaise,
        batchAllocations,
      };
      const group = groups.get(product.farmer.toString()) ?? {
        farmer: product.farmer,
        items: [],
        subtotalPaise: 0,
      };
      group.items.push(line);
      group.subtotalPaise += lineTotalPaise;
      groups.set(product.farmer.toString(), group);
    }

    const status = fields.paymentMethod === "cod" ? "Confirmed" : "Pending";
    const orders = [];
    for (const group of groups.values()) {
      const [order] = await Order.create(
        [
          {
            customer: customerId,
            farmer: group.farmer,
            deliveryAddress: addressSnapshot(address),
            items: group.items,
            subtotalPaise: group.subtotalPaise,
            totalPaise: group.subtotalPaise,
            status,
            paymentStatus: "pending",
            paymentMethod: fields.paymentMethod,
            statusHistory: [{ status, changedBy: customerId, note: "Customer checkout" }],
          },
        ],
        { session },
      );
      orders.push(order);
    }
    cart.items = [];
    await cart.save({ session });
    return orders;
  });
}

export async function listCustomerOrders(customerId) {
  return Order.find({ customer: customerId }).sort({ createdAt: -1 });
}

export async function getCustomerOrder(customerId, orderId) {
  requireObjectId(orderId, "Order ID");
  const order = await Order.findOne({ _id: orderId, customer: customerId });
  if (!order) throw new HttpError(404, "Order was not found");
  return order;
}

export async function cancelCustomerOrder(customerId, orderId) {
  requireObjectId(orderId, "Order ID");
  return withTransaction(async (session) => {
    const order = await Order.findOne({ _id: orderId, customer: customerId }).session(session);
    if (!order) throw new HttpError(404, "Order was not found");
    if (
      !ORDERABLE_STATUSES.has(order.status) ||
      order.paymentStatus !== "pending" ||
      order.reservationReleasedAt
    ) {
      throw new HttpError(409, "This order can no longer be cancelled");
    }
    if (order.paymentMethod === "razorpay" && await Payment.exists({ order: order._id, status: "pending" }).session(session)) {
      throw new HttpError(409, "Finish or fail the active online payment before cancelling this order");
    }
    await restoreOrderReservation(order, session);
    order.status = "Cancelled";
    if (order.paymentMethod === "razorpay") order.paymentStatus = "cancelled";
    order.reservationReleasedAt = new Date();
    order.statusHistory.push({
      status: "Cancelled",
      changedBy: customerId,
      note: "Cancelled by customer before fulfillment",
    });
    await order.save({ session });
    return order;
  });
}

export async function listFarmerOrders(farmerId) {
  return Order.find({ farmer: farmerId }).sort({ createdAt: -1 });
}

export async function transitionFarmerOrder(farmerId, orderId, nextStatus, note) {
  requireObjectId(orderId, "Order ID");
  return withTransaction(async (session) => {
    const order = await Order.findOne({ _id: orderId, farmer: farmerId }).session(session);
    if (!order) throw new HttpError(404, "Order was not found");
    if (!FARMER_TRANSITIONS[order.status]?.has(nextStatus)) {
      throw new HttpError(409, `Order cannot transition from ${order.status} to ${nextStatus}`);
    }
    if (
      nextStatus !== "Rejected" &&
      order.status === "Confirmed" &&
      order.paymentMethod !== "cod" &&
      order.paymentStatus !== "paid"
    ) {
      throw new HttpError(409, "Online payment must be verified before farmer acceptance");
    }

    if (nextStatus === "Rejected") {
      await restoreOrderReservation(order, session);
      order.reservationReleasedAt = new Date();
    }
    order.status = nextStatus;
    order.statusHistory.push({
      status: nextStatus,
      changedBy: farmerId,
      ...(note ? { note } : {}),
    });
    await order.save({ session });
    return order;
  });
}
