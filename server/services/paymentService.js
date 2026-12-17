import crypto from "node:crypto";
import Razorpay from "razorpay";
import mongoose from "mongoose";
import { Order, Payment } from "../models/index.js";
import { HttpError } from "../utils/httpError.js";
import { withTransaction } from "./transaction.js";

let client;
const creationLocks = new Map();

function getRazorpay() {
  if (!process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") || !process.env.RAZORPAY_KEY_SECRET) {
    throw new HttpError(503, "Online payment is not configured");
  }
  client ??= new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  return client;
}

export function assertRazorpayTestMode() {
  if (!process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") || !process.env.RAZORPAY_KEY_SECRET) {
    throw new HttpError(503, "Razorpay test-mode credentials are not configured");
  }
}

export function setRazorpayClientForTests(value) {
  client = value;
}

function signatureMatches(expected, actual) {
  if (typeof actual !== "string" || !/^[a-f\d]{64}$/i.test(actual)) return false;
  const left = Buffer.from(expected, "hex");
  const right = Buffer.from(actual, "hex");
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function verifyCheckoutSignature(orderId, paymentId, signature) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) throw new HttpError(503, "Online payment is not configured");
  const expected = crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  return signatureMatches(expected, signature);
}

function verifyWebhookSignature(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) throw new HttpError(503, "Payment webhook is not configured");
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return signatureMatches(expected, signature);
}

async function ensurePaymentOrder(customerId, orderId) {
  if (!mongoose.isValidObjectId(orderId)) throw new HttpError(400, "Order ID is invalid");
  const lockKey = orderId.toString();
  const existingLock = creationLocks.get(lockKey);
  if (existingLock) return existingLock;
  const operation = (async () => {
    const order = await Order.findOne({ _id: orderId, customer: customerId });
    if (!order) throw new HttpError(404, "Order was not found");
    if (order.paymentMethod !== "razorpay" || order.status !== "Pending" || order.paymentStatus !== "pending" || order.reservationReleasedAt) {
      throw new HttpError(409, "This order is not eligible for online payment");
    }
    let payment = await Payment.findOne({ order: order._id, provider: "razorpay" }).sort({ createdAt: -1 });
    if (payment?.providerOrderId) {
      if (payment.status === "failed") {
        payment.status = "pending";
        payment.failureCode = undefined;
        payment.failureDescription = undefined;
        await payment.save();
      }
      return payment;
    }
    if (!payment) {
      try {
        payment = await Payment.create({
          order: order._id,
          customer: customerId,
          provider: "razorpay",
          amountPaise: order.totalPaise,
          status: "pending",
          idempotencyKey: `razorpay:${order._id}`,
        });
      } catch (error) {
        if (error.code !== 11000) throw error;
        payment = await Payment.findOne({ order: order._id, provider: "razorpay" });
      }
    } else if (payment.status === "failed") {
      payment.status = "pending";
      payment.failureCode = undefined;
      payment.failureDescription = undefined;
      await payment.save();
    }
    const now = new Date();
    const claimed = await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        providerOrderId: { $exists: false },
        $or: [
          { providerOrderLeaseUntil: { $exists: false } },
          { providerOrderLeaseUntil: { $lte: now } },
        ],
      },
      { $set: { providerOrderLeaseUntil: new Date(now.getTime() + 120_000) } },
      { new: true },
    );
    if (!claimed) {
      const current = await Payment.findById(payment._id);
      if (current?.providerOrderId) return current;
      throw new HttpError(409, "Payment checkout is already being prepared. Please try again shortly");
    }
    const providerOrder = await getRazorpay().orders.create({
      amount: order.totalPaise,
      currency: "INR",
      receipt: `f2h_${order._id.toString()}`.slice(0, 40),
      notes: { farm2homeOrderId: order._id.toString() },
    });
    if (providerOrder.amount !== order.totalPaise || providerOrder.currency !== "INR") {
      throw new HttpError(502, "Payment provider returned an unexpected order total");
    }
    return Payment.findOneAndUpdate(
      { _id: payment._id, providerOrderLeaseUntil: { $exists: true } },
      { $set: { providerOrderId: providerOrder.id }, $unset: { providerOrderLeaseUntil: 1 } },
      { new: true },
    );
  })();
  creationLocks.set(lockKey, operation);
  try { return await operation; } finally { creationLocks.delete(lockKey); }
}

export async function createCustomerPaymentOrder(customerId, orderId) {
  getRazorpay();
  const payment = await ensurePaymentOrder(customerId, orderId);
  return {
    keyId: process.env.RAZORPAY_KEY_ID,
    providerOrderId: payment.providerOrderId,
    amountPaise: payment.amountPaise,
    currency: "INR",
  };
}

async function markCaptured({ providerOrderId, providerPaymentId, customerId, signatureVerified = false, payloadPayment }) {
  return withTransaction(async (session) => {
    const payment = await Payment.findOne({ provider: "razorpay", providerOrderId }).session(session);
    if (!payment) throw new HttpError(404, "Payment attempt was not found");
    if (customerId && !payment.customer.equals(customerId)) throw new HttpError(404, "Payment attempt was not found");
    if (payment.status === "paid") {
      if (payment.providerPaymentId !== providerPaymentId) throw new HttpError(409, "A different payment has already completed this order");
      return Order.findById(payment.order).session(session);
    }
    const order = await Order.findOne({ _id: payment.order, customer: payment.customer }).session(session);
    if (!order || order.reservationReleasedAt || order.status !== "Pending" || order.paymentStatus !== "pending") {
      throw new HttpError(409, "This order reservation is no longer active");
    }
    if (payloadPayment && (payloadPayment.order_id !== payment.providerOrderId || payloadPayment.amount !== payment.amountPaise || payloadPayment.currency !== "INR")) {
      throw new HttpError(400, "Payment details do not match this order");
    }
    payment.status = "paid";
    payment.providerPaymentId = providerPaymentId;
    payment.verifiedAt = new Date();
    await payment.save({ session });
    order.paymentStatus = "paid";
    order.status = "Confirmed";
    order.statusHistory.push({ status: "Confirmed", changedBy: payment.customer, note: signatureVerified ? "Razorpay payment verified" : "Razorpay capture confirmed by webhook" });
    await order.save({ session });
    return order;
  });
}

export async function verifyCustomerPayment(customerId, orderId, fields) {
  const order = await Order.findOne({ _id: orderId, customer: customerId });
  if (!order) throw new HttpError(404, "Order was not found");
  const payment = await Payment.findOne({ order: order._id, providerOrderId: fields.razorpay_order_id, provider: "razorpay" });
  if (!payment || !payment.customer.equals(customerId)) throw new HttpError(404, "Payment attempt was not found");
  if (!verifyCheckoutSignature(fields.razorpay_order_id, fields.razorpay_payment_id, fields.razorpay_signature)) {
    throw new HttpError(400, "Payment signature could not be verified");
  }
  const providerPayment = await getRazorpay().payments.fetch(fields.razorpay_payment_id);
  if (providerPayment.order_id !== payment.providerOrderId || providerPayment.amount !== payment.amountPaise || providerPayment.currency !== "INR" || providerPayment.status !== "captured") {
    throw new HttpError(409, "Payment has not been captured for this order");
  }
  return markCaptured({ providerOrderId: payment.providerOrderId, providerPaymentId: providerPayment.id, customerId, signatureVerified: true, payloadPayment: providerPayment });
}

export async function recordCustomerPaymentFailure(customerId, orderId, paymentId) {
  const order = await Order.findOne({ _id: orderId, customer: customerId, paymentMethod: "razorpay" });
  if (!order) throw new HttpError(404, "Order was not found");
  if (order.status !== "Pending" || order.paymentStatus !== "pending" || order.reservationReleasedAt) throw new HttpError(409, "This order is no longer awaiting payment");
  const payment = await Payment.findOne({ order: order._id, customer: customerId, provider: "razorpay" });
  if (!payment) throw new HttpError(404, "Payment attempt was not found");
  const providerPayment = await getRazorpay().payments.fetch(paymentId);
  if (providerPayment.order_id !== payment.providerOrderId || providerPayment.amount !== payment.amountPaise || providerPayment.currency !== "INR" || providerPayment.status !== "failed") {
    throw new HttpError(409, "Payment provider has not confirmed this failed attempt");
  }
  if (payment.status === "paid") throw new HttpError(409, "This order is already paid");
  payment.status = "failed";
  payment.providerPaymentId = providerPayment.id;
  payment.failureCode = providerPayment.error_code ?? "payment_failed";
  payment.failureDescription = providerPayment.error_description ?? "Payment attempt failed";
  await payment.save();
  return { paymentStatus: "pending", attemptStatus: "failed" };
}

export async function processRazorpayWebhook(rawBody, signature, eventId) {
  if (!Buffer.isBuffer(rawBody) || !verifyWebhookSignature(rawBody, signature)) throw new HttpError(400, "Webhook signature is invalid");
  let event;
  try { event = JSON.parse(rawBody.toString("utf8")); } catch { throw new HttpError(400, "Webhook body is invalid"); }
  if (!eventId || typeof event.event !== "string") throw new HttpError(400, "Webhook event metadata is missing");
  const entity = event.payload?.payment?.entity;
  if (!entity?.order_id) return { received: true, ignored: true };
  const payment = await Payment.findOne({ provider: "razorpay", providerOrderId: entity.order_id });
  if (!payment) return { received: true, ignored: true };
  if (payment.events.some((entry) => entry.eventId === eventId)) return { received: true, duplicate: true };
  if (event.event === "payment.captured") {
    if (entity.status !== "captured") throw new HttpError(400, "Captured webhook has an invalid payment status");
    await markCaptured({ providerOrderId: entity.order_id, providerPaymentId: entity.id, payloadPayment: entity });
  } else if (event.event === "payment.failed") {
    if (entity.status !== "failed" || entity.amount !== payment.amountPaise || entity.currency !== "INR") {
      throw new HttpError(400, "Failed webhook payment details do not match this order");
    }
    await withTransaction(async (session) => {
      const current = await Payment.findOne({ _id: payment._id, status: { $ne: "paid" }, "events.eventId": { $ne: eventId } }).session(session);
      if (!current) return;
      current.status = "failed";
      current.failureCode = entity.error_code ?? "payment_failed";
      current.failureDescription = entity.error_description ?? "Payment attempt failed";
      current.events.push({ eventId, eventType: event.event });
      await current.save({ session });
    });
    return { received: true };
  }
  await Payment.updateOne({ _id: payment._id, "events.eventId": { $ne: eventId } }, { $push: { events: { eventId, eventType: event.event } } });
  return { received: true };
}
