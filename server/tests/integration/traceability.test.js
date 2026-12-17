import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";

process.env.JWT_ACCESS_SECRET ??= "phase6-test-access-secret-012345678901234567890";
process.env.JWT_REFRESH_SECRET ??= "phase6-test-refresh-secret-012345678901234567890";

const [{ default: app }, database, models] = await Promise.all([
  import("../../app.js"),
  import("../../config/database.js"),
  import("../../models/index.js"),
]);

const { connectDatabase, disconnectDatabase } = database;
const { Farm, MilkBatch, Order, Product, QualityReport, RefreshSession, User } = models;
const appServer = app.listen(0);
const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const emails = {
  farmer: `trace-farmer-${runId}@example.test`,
  customer: `trace-customer-${runId}@example.test`,
  otherCustomer: `trace-other-${runId}@example.test`,
  admin: `trace-admin-${runId}@example.test`,
};
const createdUsers = [];
let farmer;
let customer;
let admin;
let farmerCookies;
let customerCookies;
let otherCustomerCookies;
let adminCookies;
let farmerCsrf;
let adminCsrf;
let product;
let batch;

function getCookies(response) {
  return response.headers["set-cookie"].map((cookie) => cookie.split(";")[0]);
}

function getCookie(cookies, name) {
  return cookies.find((cookie) => cookie.startsWith(`${name}=`))?.slice(name.length + 1);
}

async function register(email, name, role = "customer") {
  const response = await request(appServer)
    .post("/api/v1/auth/register")
    .send({ name, email, password: "phase6-test-account-password", role });
  assert.equal(response.status, 201);
  const user = await User.findOne({ email });
  createdUsers.push(user._id);
  return { cookies: getCookies(response), user };
}

function qualityPayload(value) {
  return {
    testedAt: new Date().toISOString(),
    testDetails: [{ name: "Example test field", value, unit: "submitted unit" }],
    source: "Farmer-submitted example source",
  };
}

before(async () => {
  await connectDatabase();

  const farmerResult = await register(emails.farmer, "Trace Farmer", "farmer");
  farmer = farmerResult.user;
  farmerCookies = farmerResult.cookies;
  farmerCsrf = getCookie(farmerCookies, "farm2home_csrf");

  const customerResult = await register(emails.customer, "Trace Customer");
  customer = customerResult.user;
  customerCookies = customerResult.cookies;

  const otherResult = await register(emails.otherCustomer, "Other Customer");
  otherCustomerCookies = otherResult.cookies;

  const [adminUser] = await User.create([
    {
      name: "Trace Admin",
      email: emails.admin,
      passwordHash: await bcrypt.hash("phase6-admin-test-password", 12),
      role: "admin",
    },
  ]);
  admin = adminUser;
  createdUsers.push(admin._id);
  const adminLogin = await request(appServer)
    .post("/api/v1/admin/auth/login")
    .send({ email: emails.admin, password: "phase6-admin-test-password" });
  assert.equal(adminLogin.status, 200);
  adminCookies = getCookies(adminLogin);
  adminCsrf = getCookie(adminCookies, "farm2home_csrf");

  const farmResponse = await request(appServer)
    .put("/api/v1/farms/me")
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send({
      name: "Trace Farm",
      address: {
        line1: "6 Batch Road",
        city: "Pune",
        state: "Maharashtra",
        postalCode: "411001",
      },
      location: { type: "Point", coordinates: [73.8567, 18.5204] },
      cowCount: 2,
      buffaloCount: 1,
    });
  assert.equal(farmResponse.status, 200);
  const productResponse = await request(appServer)
    .post("/api/v1/farmer/me/products")
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send({
      milkType: "cow",
      name: "Traceable Cow Milk",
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
      batchId: `TRACE-${runId}`,
      productId: product._id.toString(),
      milkType: "cow",
      collectedAt: new Date().toISOString(),
      producedLitres: 12,
      handlingInformation: "Submitted batch handling note",
    });
  assert.equal(batchResponse.status, 201, JSON.stringify(batchResponse.body));
  batch = await MilkBatch.findById(batchResponse.body.batch._id);

  await Order.create({
    customer: customer._id,
    farmer: farmer._id,
    deliveryAddress: {
      recipientName: "Trace Customer",
      phone: "9876543210",
      line1: "7 Trace Street",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
    },
    items: [
      {
        product: product._id,
        farmer: farmer._id,
        productName: product.name,
        milkType: "cow",
        quantityLitres: 2,
        unitPricePaise: 6200,
        lineTotalPaise: 12400,
        batchAllocations: [{ batch: batch._id, quantityLitres: 2 }],
      },
    ],
    subtotalPaise: 12400,
    totalPaise: 12400,
    paymentMethod: "cod",
    status: "Delivered",
    paymentStatus: "paid",
  });
});

after(async () => {
  try {
    const userIds = createdUsers;
    await QualityReport.deleteMany({ farmer: { $in: userIds } });
    await Order.deleteMany({ $or: [{ customer: { $in: userIds } }, { farmer: { $in: userIds } }] });
    await MilkBatch.deleteMany({ farmer: { $in: userIds } });
    await Product.deleteMany({ farmer: { $in: userIds } });
    await Farm.deleteMany({ farmer: { $in: userIds } });
    await RefreshSession.deleteMany({ user: { $in: userIds } });
    await User.deleteMany({ _id: { $in: userIds } });
  } finally {
    await new Promise((resolve, reject) => {
      appServer.close((error) => (error ? reject(error) : resolve()));
    });
    await disconnectDatabase();
  }
  assert.equal(mongoose.connection.readyState, 0);
});

test("batch creation updates available product stock transactionally", async () => {
  assert.equal(batch.availableLitres, 12);
  const currentProduct = await Product.findById(product._id);
  assert.equal(currentProduct.availableQuantityLitres, 12);

  const changedMilkType = await request(appServer)
    .patch(`/api/v1/farmer/me/products/${product._id}`)
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send({ milkType: "buffalo" });
  assert.equal(changedMilkType.status, 409);
});

test("quality submissions remain unverified until admin review", async () => {
  const submitted = await request(appServer)
    .post(`/api/v1/farmer/me/batches/${batch._id}/quality-reports`)
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send(qualityPayload("Actual farmer-submitted value"));

  assert.equal(submitted.status, 201);
  assert.equal(submitted.body.report.status, "submitted");
  const reportId = submitted.body.report._id;

  const farmerBatches = await request(appServer)
    .get("/api/v1/farmer/me/batches")
    .set("Cookie", farmerCookies);
  assert.equal(farmerBatches.status, 200);
  const farmerBatch = farmerBatches.body.batches.find(({ _id }) => _id === batch._id.toString());
  assert.equal(farmerBatch.qualityReports[0].status, "submitted");

  const deniedReview = await request(appServer)
    .post(`/api/v1/admin/quality-reports/${reportId}/verify`)
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send({});
  assert.equal(deniedReview.status, 403);

  const verified = await request(appServer)
    .post(`/api/v1/admin/quality-reports/${reportId}/verify`)
    .set("Cookie", adminCookies)
    .set("x-csrf-token", adminCsrf)
    .send({ reviewNote: "Reviewed submitted information" });
  assert.equal(verified.status, 200);
  assert.equal(verified.body.report.status, "verified");
  assert.equal(verified.body.report.reviewedBy, admin._id.toString());

  const duplicateReview = await request(appServer)
    .post(`/api/v1/admin/quality-reports/${reportId}/verify`)
    .set("Cookie", adminCookies)
    .set("x-csrf-token", adminCsrf)
    .send({});
  assert.equal(duplicateReview.status, 404);

  const adminReports = await request(appServer)
    .get("/api/v1/admin/quality-reports")
    .set("Cookie", adminCookies);
  assert.equal(adminReports.status, 200);
  assert.ok(adminReports.body.reports.some(({ _id }) => _id === reportId));

  const secondReport = await request(appServer)
    .post(`/api/v1/farmer/me/batches/${batch._id}/quality-reports`)
    .set("Cookie", farmerCookies)
    .set("x-csrf-token", farmerCsrf)
    .send(qualityPayload("Second submitted result"));
  const rejected = await request(appServer)
    .post(`/api/v1/admin/quality-reports/${secondReport.body.report._id}/reject`)
    .set("Cookie", adminCookies)
    .set("x-csrf-token", adminCsrf)
    .send({ reviewNote: "Insufficient report detail" });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.report.status, "rejected");
});

test("traceability returns only purchased batch allocations to the order owner", async () => {
  const report = await QualityReport.findOne({ batch: batch._id, status: "verified" });
  const order = await Order.findOne({ customer: customer._id });
  assert.ok(order);
  assert.ok(report);

  const response = await request(appServer)
    .get(`/api/v1/orders/${order._id}/traceability`)
    .set("Cookie", customerCookies);
  assert.equal(response.status, 200);
  assert.equal(response.body.items[0].batches[0].batch.batchId, batch.batchId);
  assert.equal(response.body.items[0].batches[0].batch.qualityReports[0].status, "verified");
  assert.equal(
    response.body.items[0].batches[0].batch.qualityReports[0].testDetails[0].value,
    "Actual farmer-submitted value",
  );

  const denied = await request(appServer)
    .get(`/api/v1/orders/${order._id}/traceability`)
    .set("Cookie", otherCustomerCookies);
  assert.equal(denied.status, 404);
});
