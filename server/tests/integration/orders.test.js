import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";

process.env.JWT_ACCESS_SECRET ??= "phase7-test-access-secret-012345678901234567890";
process.env.JWT_REFRESH_SECRET ??= "phase7-test-refresh-secret-012345678901234567890";

const [{ default: app }, database, models] = await Promise.all([
  import("../../app.js"),
  import("../../config/database.js"),
  import("../../models/index.js"),
]);

const { connectDatabase, disconnectDatabase } = database;
const { Cart, Farm, MilkBatch, Order, Payment, Product, RefreshSession, User } = models;
const { setRazorpayClientForTests } = await import("../../services/paymentService.js");
const appServer = app.listen(0);
const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const emails = {
  farmer: `phase7-farmer-${runId}@example.test`,
  otherFarmer: `phase7-other-farmer-${runId}@example.test`,
  customer: `phase7-customer-${runId}@example.test`,
  secondCustomer: `phase7-second-customer-${runId}@example.test`,
  admin: `phase7-admin-${runId}@example.test`,
};
const createdUserIds = [];
let farmer;
let otherFarmer;
let customer;
let product;
let batch;
let otherProduct;
let otherBatch;
let farmerCookies;
let otherFarmerCookies;
let customerCookies;
let secondCustomerCookies;
let adminCookies;
let farmerCsrf;
let otherFarmerCsrf;
let customerCsrf;
let secondCustomerCsrf;
let adminCsrf;
let customerAddressId;
let secondCustomerAddressId;

function cookiesFrom(response) {
  return response.headers["set-cookie"].map((cookie) => cookie.split(";")[0]);
}

function cookieValue(cookies, name) {
  return cookies.find((cookie) => cookie.startsWith(`${name}=`))?.slice(name.length + 1);
}

async function register(email, name, role = "customer") {
  const response = await request(appServer)
    .post("/api/v1/auth/register")
    .send({ name, email, password: "phase7-test-account-password", role });
  assert.equal(response.status, 201);
  const user = await User.findOne({ email });
  createdUserIds.push(user._id);
  return { user, cookies: cookiesFrom(response) };
}

async function addAddress(cookies, csrf) {
  const response = await request(appServer)
    .post("/api/v1/users/me/addresses")
    .set("Cookie", cookies)
    .set("x-csrf-token", csrf)
    .send({
      recipientName: "Test Recipient",
      phone: "9876543210",
      line1: "12 Order Street",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
    });
  assert.equal(response.status, 201);
  return response.body.addresses.at(-1)._id;
}

async function addToCart(cookies, csrf, addressId, quantityLitres, paymentMethod = "cod") {
  const added = await request(appServer)
    .post("/api/v1/customer/cart/items")
    .set("Cookie", cookies)
    .set("x-csrf-token", csrf)
    .send({ productId: product._id.toString(), quantityLitres });
  assert.equal(added.status, 200, JSON.stringify(added.body));
  return request(appServer)
    .post("/api/v1/customer/orders")
    .set("Cookie", cookies)
    .set("x-csrf-token", csrf)
    .send({ addressId, paymentMethod });
}

async function currentInventory() {
  const [currentProduct, currentBatch] = await Promise.all([
    Product.findById(product._id),
    MilkBatch.findById(batch._id),
  ]);
  return { product: currentProduct, batch: currentBatch };
}

before(async () => {
  await connectDatabase();
  const farmerResult = await register(emails.farmer, "Phase 7 Farmer", "farmer");
  farmer = farmerResult.user;
  farmerCookies = farmerResult.cookies;
  farmerCsrf = cookieValue(farmerCookies, "farm2home_csrf");

  const otherFarmerResult = await register(emails.otherFarmer, "Other Phase 7 Farmer", "farmer");
  otherFarmer = otherFarmerResult.user;
  otherFarmerCookies = otherFarmerResult.cookies;
  otherFarmerCsrf = cookieValue(otherFarmerCookies, "farm2home_csrf");

  const customerResult = await register(emails.customer, "Phase 7 Customer");
  customer = customerResult.user;
  customerCookies = customerResult.cookies;
  customerCsrf = cookieValue(customerCookies, "farm2home_csrf");

  const secondCustomerResult = await register(emails.secondCustomer, "Second Phase 7 Customer");
  secondCustomerCookies = secondCustomerResult.cookies;
  secondCustomerCsrf = cookieValue(secondCustomerCookies, "farm2home_csrf");

  const [adminUser] = await User.create([
    {
      name: "Phase 7 Admin",
      email: emails.admin,
      passwordHash: await bcrypt.hash("phase7-admin-test-password", 12),
      role: "admin",
    },
  ]);
  createdUserIds.push(adminUser._id);
  const adminLogin = await request(appServer)
    .post("/api/v1/admin/auth/login")
    .send({ email: emails.admin, password: "phase7-admin-test-password" });
  assert.equal(adminLogin.status, 200);
  adminCookies = cookiesFrom(adminLogin);
  adminCsrf = cookieValue(adminCookies, "farm2home_csrf");

  customerAddressId = await addAddress(customerCookies, customerCsrf);
  secondCustomerAddressId = await addAddress(secondCustomerCookies, secondCustomerCsrf);

  const farmResponse = await request(appServer)
    .put("/api/v1/farms/me")
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send({
      name: "Phase 7 Farm",
      address: {
        line1: "11 Farm Road",
        city: "Pune",
        state: "Maharashtra",
        postalCode: "411001",
      },
      location: { type: "Point", coordinates: [73.8567, 18.5204] },
      cowCount: 3,
      buffaloCount: 1,
    });
  assert.equal(farmResponse.status, 200);

  const productResponse = await request(appServer)
    .post("/api/v1/farmer/me/products")
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send({
      milkType: "cow",
      name: "Phase 7 Cow Milk",
      pricePaise: 6200,
      dailyQuantityLitres: 20,
    });
  assert.equal(productResponse.status, 201);
  product = await Product.findById(productResponse.body.product._id);

  const batchResponse = await request(appServer)
    .post("/api/v1/farmer/me/batches")
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send({
      batchId: `PHASE7-${runId}`,
      productId: product._id.toString(),
      milkType: "cow",
      collectedAt: new Date().toISOString(),
      producedLitres: 8,
      handlingInformation: "Test fixture batch",
    });
  assert.equal(batchResponse.status, 201);
  batch = await MilkBatch.findById(batchResponse.body.batch._id);

  const approved = await request(appServer)
    .post(`/api/v1/admin/farmers/${farmer._id}/approve`)
    .set("Cookie", adminCookies)
    .set("x-csrf-token", adminCsrf)
    .send({ reviewNote: "Verified integration test fixture" });
  assert.equal(approved.status, 200);

  const otherFarmResponse = await request(appServer)
    .put("/api/v1/farms/me")
    .set("Cookie", otherFarmerCookies)
    .set("x-csrf-token", otherFarmerCsrf)
    .send({
      name: "Other Phase 7 Farm",
      address: {
        line1: "12 Farm Road",
        city: "Pune",
        state: "Maharashtra",
        postalCode: "411001",
      },
      location: { type: "Point", coordinates: [73.8568, 18.5205] },
      cowCount: 2,
      buffaloCount: 0,
    });
  assert.equal(otherFarmResponse.status, 200);
  const otherProductResponse = await request(appServer)
    .post("/api/v1/farmer/me/products")
    .set("Cookie", otherFarmerCookies)
    .set("x-csrf-token", otherFarmerCsrf)
    .send({
      milkType: "buffalo",
      name: "Other Farmer Buffalo Milk",
      pricePaise: 5000,
      dailyQuantityLitres: 10,
    });
  assert.equal(otherProductResponse.status, 201);
  otherProduct = await Product.findById(otherProductResponse.body.product._id);
  const otherBatchResponse = await request(appServer)
    .post("/api/v1/farmer/me/batches")
    .set("Cookie", otherFarmerCookies)
    .set("x-csrf-token", otherFarmerCsrf)
    .send({
      batchId: `PHASE7-OTHER-${runId}`,
      productId: otherProduct._id.toString(),
      milkType: "buffalo",
      collectedAt: new Date().toISOString(),
      producedLitres: 4,
    });
  assert.equal(otherBatchResponse.status, 201);
  otherBatch = await MilkBatch.findById(otherBatchResponse.body.batch._id);
  const otherApproved = await request(appServer)
    .post(`/api/v1/admin/farmers/${otherFarmer._id}/approve`)
    .set("Cookie", adminCookies)
    .set("x-csrf-token", adminCsrf)
    .send({ reviewNote: "Verified second test farm" });
  assert.equal(otherApproved.status, 200);
});

after(async () => {
  try {
    const orders = await Order.find({
      $or: [{ customer: { $in: createdUserIds } }, { farmer: { $in: createdUserIds } }],
    }).distinct("_id");
    await Cart.deleteMany({ customer: { $in: createdUserIds } });
    await Payment.deleteMany({ customer: { $in: createdUserIds } });
    await Order.deleteMany({ _id: { $in: orders } });
    await MilkBatch.deleteMany({ farmer: { $in: createdUserIds } });
    await Product.deleteMany({ farmer: { $in: createdUserIds } });
    await Farm.deleteMany({ farmer: { $in: createdUserIds } });
    await RefreshSession.deleteMany({ user: { $in: createdUserIds } });
    await User.deleteMany({ _id: { $in: createdUserIds } });
  } finally {
    await new Promise((resolve, reject) => {
      appServer.close((error) => (error ? reject(error) : resolve()));
    });
    await disconnectDatabase();
  }
  assert.equal(mongoose.connection.readyState, 0);
});

test("customer cart checkout snapshots price and creates one reserved order per farmer", async () => {
  const added = await request(appServer)
    .post("/api/v1/customer/cart/items")
    .set("Cookie", customerCookies)
    .set("x-csrf-token", customerCsrf)
    .send({ productId: product._id.toString(), quantityLitres: 2 });
  assert.equal(added.status, 200);
  const incremented = await request(appServer)
    .post("/api/v1/customer/cart/items")
    .set("Cookie", customerCookies)
    .set("x-csrf-token", customerCsrf)
    .send({ productId: product._id.toString(), quantityLitres: 1 });
  assert.equal(incremented.status, 200);
  const adjusted = await request(appServer)
    .patch(`/api/v1/customer/cart/items/${product._id}`)
    .set("Cookie", customerCookies)
    .set("x-csrf-token", customerCsrf)
    .send({ quantityLitres: 2 });
  assert.equal(adjusted.status, 200);
  const cart = await request(appServer).get("/api/v1/customer/cart").set("Cookie", customerCookies);
  assert.equal(cart.status, 200);
  assert.equal(cart.body.cart.items[0].quantityLitres, 2);
  const secondFarmerItem = await request(appServer)
    .post("/api/v1/customer/cart/items")
    .set("Cookie", customerCookies)
    .set("x-csrf-token", customerCsrf)
    .send({ productId: otherProduct._id.toString(), quantityLitres: 1 });
  assert.equal(secondFarmerItem.status, 200);
  const removedItem = await request(appServer)
    .delete(`/api/v1/customer/cart/items/${otherProduct._id}`)
    .set("Cookie", customerCookies)
    .set("x-csrf-token", customerCsrf);
  assert.equal(removedItem.status, 200);
  const restoredItem = await request(appServer)
    .post("/api/v1/customer/cart/items")
    .set("Cookie", customerCookies)
    .set("x-csrf-token", customerCsrf)
    .send({ productId: otherProduct._id.toString(), quantityLitres: 1 });
  assert.equal(restoredItem.status, 200);

  const checkout = await request(appServer)
    .post("/api/v1/customer/orders")
    .set("Cookie", customerCookies)
    .set("x-csrf-token", customerCsrf)
    .send({ addressId: customerAddressId, paymentMethod: "cod" });
  assert.equal(checkout.status, 201, JSON.stringify(checkout.body));
  assert.equal(checkout.body.orders.length, 2);
  const order = checkout.body.orders.find(
    ({ farmer: farmerId }) => farmerId === farmer._id.toString(),
  );
  const otherOrder = checkout.body.orders.find(
    ({ farmer: farmerId }) => farmerId === otherFarmer._id.toString(),
  );
  assert.ok(order);
  assert.ok(otherOrder);
  assert.equal(order.status, "Confirmed");
  assert.equal(order.paymentStatus, "pending");
  assert.equal(order.items[0].unitPricePaise, 6200);
  assert.equal(order.totalPaise, 12400);
  assert.equal(order.items[0].batchAllocations[0].quantityLitres, 2);

  const customerOrders = await request(appServer)
    .get("/api/v1/customer/orders")
    .set("Cookie", customerCookies);
  assert.equal(customerOrders.status, 200);
  assert.ok(customerOrders.body.orders.some(({ _id }) => _id === order._id));
  const customerOrderDetails = await request(appServer)
    .get(`/api/v1/customer/orders/${order._id}`)
    .set("Cookie", customerCookies);
  assert.equal(customerOrderDetails.status, 200);
  assert.equal(customerOrderDetails.body.order.status, "Confirmed");
  assert.equal(customerOrderDetails.body.order.paymentStatus, "pending");

  const [orders, storedCart, inventory, otherInventory] = await Promise.all([
    Order.find({ customer: customer._id }),
    Cart.findOne({ customer: customer._id }),
    currentInventory(),
    Promise.all([Product.findById(otherProduct._id), MilkBatch.findById(otherBatch._id)]),
  ]);
  assert.equal(orders.length, 2);
  assert.equal(storedCart.items.length, 0);
  assert.equal(inventory.product.availableQuantityLitres, 6);
  assert.equal(inventory.batch.availableLitres, 6);
  assert.equal(inventory.batch.reservedLitres, 2);
  assert.equal(otherInventory[0].availableQuantityLitres, 3);
  assert.equal(otherInventory[1].availableLitres, 3);
  assert.equal(otherInventory[1].reservedLitres, 1);
});

test("customer cancellation restores stock and ownership prevents cross-account access", async () => {
  const orders = await Order.find({ customer: customer._id });
  const order = orders.find(({ farmer: farmerId }) => farmerId.equals(farmer._id));
  const privateView = await request(appServer)
    .get(`/api/v1/customer/orders/${order._id}`)
    .set("Cookie", secondCustomerCookies);
  assert.equal(privateView.status, 404);

  const forbiddenFarmerWrite = await request(appServer)
    .patch(`/api/v1/farmer/me/orders/${order._id}/status`)
    .set("Cookie", otherFarmerCookies)
    .set("x-csrf-token", otherFarmerCsrf)
    .send({ status: "Accepted" });
  assert.equal(forbiddenFarmerWrite.status, 404);

  for (const customerOrder of orders) {
    const cancelled = await request(appServer)
      .post(`/api/v1/customer/orders/${customerOrder._id}/cancel`)
      .set("Cookie", customerCookies)
      .set("x-csrf-token", customerCsrf)
      .send({});
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.order.status, "Cancelled");
  }
  const [inventory, otherInventory] = await Promise.all([
    currentInventory(),
    Promise.all([Product.findById(otherProduct._id), MilkBatch.findById(otherBatch._id)]),
  ]);
  assert.equal(inventory.product.availableQuantityLitres, 8);
  assert.equal(inventory.batch.availableLitres, 8);
  assert.equal(inventory.batch.reservedLitres, 0);
  assert.equal(otherInventory[0].availableQuantityLitres, 4);
  assert.equal(otherInventory[1].availableLitres, 4);
  assert.equal(otherInventory[1].reservedLitres, 0);
});

test("farmer fulfillment transitions are ordered and rejection releases inventory", async () => {
  const checkout = await addToCart(customerCookies, customerCsrf, customerAddressId, 1);
  assert.equal(checkout.status, 201);
  const orderId = checkout.body.orders[0]._id;

  const initialCustomerView = await request(appServer)
    .get(`/api/v1/customer/orders/${orderId}`)
    .set("Cookie", customerCookies);
  assert.equal(initialCustomerView.body.order.status, "Confirmed");

  for (const status of ["Accepted", "Preparing", "ReadyForPickup"]) {
    const transition = await request(appServer)
      .patch(`/api/v1/farmer/me/orders/${orderId}/status`)
      .set("Cookie", farmerCookies)
      .set("x-csrf-token", farmerCsrf)
      .send({ status });
    assert.equal(transition.status, 200, JSON.stringify(transition.body));
    assert.equal(transition.body.order.status, status);
  }

  const refreshedCustomerView = await request(appServer)
    .get(`/api/v1/customer/orders/${orderId}`)
    .set("Cookie", customerCookies);
  assert.equal(refreshedCustomerView.status, 200);
  assert.equal(refreshedCustomerView.body.order.status, "ReadyForPickup");

  const invalidTransition = await request(appServer)
    .patch(`/api/v1/farmer/me/orders/${orderId}/status`)
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send({ status: "Preparing" });
  assert.equal(invalidTransition.status, 409);

  const rejectedOrder = await addToCart(
    customerCookies,
    customerCsrf,
    customerAddressId,
    1,
  );
  assert.equal(rejectedOrder.status, 201);
  const rejected = await request(appServer)
    .patch(`/api/v1/farmer/me/orders/${rejectedOrder.body.orders[0]._id}/status`)
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send({ status: "Rejected", note: "Unable to fulfill this delivery" });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.order.status, "Rejected");
  const inventory = await currentInventory();
  assert.equal(inventory.product.availableQuantityLitres, 7);
  assert.equal(inventory.batch.availableLitres, 7);
  assert.equal(inventory.batch.reservedLitres, 1);
});

test("online orders stay pending until payment and cancellation releases reservation", async () => {
  process.env.RAZORPAY_KEY_ID = "rzp_test_integration_key";
  process.env.RAZORPAY_KEY_SECRET = "test-only-server-secret";
  const checkout = await addToCart(
    customerCookies,
    customerCsrf,
    customerAddressId,
    1,
    "razorpay",
  );
  assert.equal(checkout.status, 201);
  const order = checkout.body.orders.find(
    ({ farmer: farmerId }) => farmerId === farmer._id.toString(),
  );
  assert.equal(order.status, "Pending");

  const prematureAcceptance = await request(appServer)
    .patch(`/api/v1/farmer/me/orders/${order._id}/status`)
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send({ status: "Accepted" });
  assert.equal(prematureAcceptance.status, 409);

  const cancelled = await request(appServer)
    .post(`/api/v1/customer/orders/${order._id}/cancel`)
    .set("Cookie", customerCookies)
    .set("x-csrf-token", customerCsrf)
    .send({});
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.order.paymentStatus, "cancelled");
  const inventory = await currentInventory();
  assert.equal(inventory.product.availableQuantityLitres, 7);
  assert.equal(inventory.batch.availableLitres, 7);
  assert.equal(inventory.batch.reservedLitres, 1);
});

test("Razorpay payment uses the backend total, verifies capture, and ignores duplicate webhook events", async () => {
  process.env.RAZORPAY_KEY_ID = "rzp_test_public_key";
  process.env.RAZORPAY_KEY_SECRET = "test-only-server-secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = "test-only-webhook-secret";
  const createdProviderOrders = new Map();
  let providerPaymentStatus = "failed";
  setRazorpayClientForTests({
    orders: { create: async ({ amount, currency }) => {
      const id = `order_test_${createdProviderOrders.size + 1}`;
      createdProviderOrders.set(id, { amount, currency });
      return { id, amount, currency };
    } },
    payments: { fetch: async (id) => ({ id, order_id: "order_test_1", amount: 6200, currency: "INR", status: providerPaymentStatus }) },
  });
  const checkout = await addToCart(customerCookies, customerCsrf, customerAddressId, 1, "razorpay");
  assert.equal(checkout.status, 201);
  const order = checkout.body.orders.find(({ farmer: farmerId }) => farmerId === farmer._id.toString());
  const inventoryBefore = await currentInventory();

  const forbidden = await request(appServer)
    .post(`/api/v1/customer/orders/${order._id}/payment`)
    .set("Cookie", secondCustomerCookies).set("x-csrf-token", secondCustomerCsrf);
  assert.equal(forbidden.status, 404);
  const paymentOrderResponses = await Promise.all([1, 2].map(() => request(appServer)
    .post(`/api/v1/customer/orders/${order._id}/payment`)
    .set("Cookie", customerCookies).set("x-csrf-token", customerCsrf)));
  const paymentOrder = paymentOrderResponses[0];
  assert.equal(paymentOrder.status, 201, JSON.stringify(paymentOrder.body));
  assert.equal(paymentOrderResponses[1].body.payment.providerOrderId, paymentOrder.body.payment.providerOrderId);
  assert.equal(paymentOrder.body.payment.amountPaise, order.totalPaise);
  assert.equal(paymentOrder.body.payment.keyId, "rzp_test_public_key");
  assert.equal(createdProviderOrders.get(paymentOrder.body.payment.providerOrderId).amount, order.totalPaise);
  const unauthorized = await request(appServer)
    .post(`/api/v1/customer/orders/${order._id}/payment`);
  assert.equal(unauthorized.status, 401);
  const failedAttempt = await request(appServer)
    .post(`/api/v1/customer/orders/${order._id}/payment/failure`)
    .set("Cookie", customerCookies).set("x-csrf-token", customerCsrf)
    .send({ razorpay_payment_id: "pay_test_failed" });
  assert.equal(failedAttempt.status, 200);
  assert.equal(failedAttempt.body.payment.attemptStatus, "failed");
  assert.equal(failedAttempt.body.payment.paymentStatus, "pending");
  const inventoryAfterFailure = await currentInventory();
  assert.equal(inventoryAfterFailure.product.availableQuantityLitres, inventoryBefore.product.availableQuantityLitres);
  assert.equal(inventoryAfterFailure.batch.reservedLitres, inventoryBefore.batch.reservedLitres);
  const retryPaymentOrder = await request(appServer)
    .post(`/api/v1/customer/orders/${order._id}/payment`)
    .set("Cookie", customerCookies).set("x-csrf-token", customerCsrf);
  assert.equal(retryPaymentOrder.body.payment.providerOrderId, paymentOrder.body.payment.providerOrderId);
  assert.equal(createdProviderOrders.size, 1);
  providerPaymentStatus = "captured";

  const signed = (await import("node:crypto")).default.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${paymentOrder.body.payment.providerOrderId}|pay_test_1`).digest("hex");
  const invalid = await request(appServer)
    .post(`/api/v1/customer/orders/${order._id}/payment/verify`)
    .set("Cookie", customerCookies).set("x-csrf-token", customerCsrf)
    .send({ razorpay_order_id: paymentOrder.body.payment.providerOrderId, razorpay_payment_id: "pay_test_1", razorpay_signature: "0".repeat(64) });
  assert.equal(invalid.status, 400);
  const verified = await request(appServer)
    .post(`/api/v1/customer/orders/${order._id}/payment/verify`)
    .set("Cookie", customerCookies).set("x-csrf-token", customerCsrf)
    .send({ razorpay_order_id: paymentOrder.body.payment.providerOrderId, razorpay_payment_id: "pay_test_1", razorpay_signature: signed });
  assert.equal(verified.status, 200, JSON.stringify(verified.body));
  assert.equal(verified.body.order.paymentStatus, "paid");
  assert.equal(verified.body.order.status, "Confirmed");
  const duplicateCallback = await request(appServer)
    .post(`/api/v1/customer/orders/${order._id}/payment/verify`)
    .set("Cookie", customerCookies).set("x-csrf-token", customerCsrf)
    .send({ razorpay_order_id: paymentOrder.body.payment.providerOrderId, razorpay_payment_id: "pay_test_1", razorpay_signature: signed });
  assert.equal(duplicateCallback.status, 200);

  const body = Buffer.from(JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: {
      id: "pay_test_1",
      order_id: paymentOrder.body.payment.providerOrderId,
      amount: order.totalPaise,
      currency: "INR",
      status: "captured",
    } } },
  }));
  const webhookSignature = (await import("node:crypto")).default.createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET).update(body).digest("hex");
  const invalidWebhook = await request(appServer).post("/api/v1/payments/razorpay/webhook")
    .set("Content-Type", "application/json").set("x-razorpay-signature", "0".repeat(64))
    .set("x-razorpay-event-id", "evt_invalid").send(body.toString("utf8"));
  assert.equal(invalidWebhook.status, 400);
  const webhook = () => request(appServer).post("/api/v1/payments/razorpay/webhook")
    .set("Content-Type", "application/json").set("x-razorpay-signature", webhookSignature)
    .set("x-razorpay-event-id", "evt_test_capture_1").send(body.toString("utf8"));
  const capturedWebhook = await webhook();
  assert.equal(capturedWebhook.status, 200, JSON.stringify(capturedWebhook.body));
  assert.equal((await webhook()).body.duplicate, true);
  const inventoryAfter = await currentInventory();
  assert.equal(inventoryAfter.product.availableQuantityLitres, inventoryBefore.product.availableQuantityLitres);
  assert.equal(inventoryAfter.batch.reservedLitres, inventoryBefore.batch.reservedLitres);
  setRazorpayClientForTests(undefined);
});

test("checkout rejects invalid addresses and prevents concurrent overselling", async () => {
  const invalidCartItem = await request(appServer)
    .post("/api/v1/customer/cart/items")
    .set("Cookie", secondCustomerCookies)
    .set("x-csrf-token", secondCustomerCsrf)
    .send({ productId: product._id.toString(), quantityLitres: 5 });
  assert.equal(invalidCartItem.status, 200);
  const invalidAddress = await request(appServer)
    .post("/api/v1/customer/orders")
    .set("Cookie", secondCustomerCookies)
    .set("x-csrf-token", secondCustomerCsrf)
    .send({
      addressId: new mongoose.Types.ObjectId().toString(),
      paymentMethod: "cod",
    });
  assert.equal(invalidAddress.status, 404);
  await request(appServer)
    .delete("/api/v1/customer/cart")
    .set("Cookie", secondCustomerCookies)
    .set("x-csrf-token", secondCustomerCsrf);

  const raceCarts = await Promise.all([
    request(appServer)
      .post("/api/v1/customer/cart/items")
      .set("Cookie", customerCookies)
      .set("x-csrf-token", customerCsrf)
      .send({ productId: product._id.toString(), quantityLitres: 4 }),
    request(appServer)
      .post("/api/v1/customer/cart/items")
      .set("Cookie", secondCustomerCookies)
      .set("x-csrf-token", secondCustomerCsrf)
      .send({ productId: product._id.toString(), quantityLitres: 4 }),
  ]);
  assert.ok(raceCarts.every((response) => response.status === 200));
  const race = await Promise.all([
    request(appServer)
      .post("/api/v1/customer/orders")
      .set("Cookie", customerCookies)
      .set("x-csrf-token", customerCsrf)
      .send({ addressId: customerAddressId, paymentMethod: "cod" }),
    request(appServer)
      .post("/api/v1/customer/orders")
      .set("Cookie", secondCustomerCookies)
      .set("x-csrf-token", secondCustomerCsrf)
      .send({ addressId: secondCustomerAddressId, paymentMethod: "cod" }),
  ]);
  assert.deepEqual(race.map((response) => response.status).sort(), [201, 409]);
  const inventory = await currentInventory();
  assert.ok(inventory.product.availableQuantityLitres >= 0);
  assert.ok(inventory.batch.availableLitres >= 0);
  assert.ok(inventory.batch.reservedLitres >= 0);
});
