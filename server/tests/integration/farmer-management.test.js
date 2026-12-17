import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import request from "supertest";

process.env.JWT_ACCESS_SECRET ??= "phase4-test-access-secret-012345678901234567890";
process.env.JWT_REFRESH_SECRET ??= "phase4-test-refresh-secret-012345678901234567890";

const [{ default: app }, database, models] = await Promise.all([
  import("../../app.js"),
  import("../../config/database.js"),
  import("../../models/index.js"),
]);

const { connectDatabase, disconnectDatabase } = database;
const { Delivery, Farm, Order, Product, RefreshSession, User } = models;
const appServer = app.listen(0);
const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const emails = [
  `farmer-one-${runId}@example.test`,
  `farmer-two-${runId}@example.test`,
  `admin-${runId}@example.test`,
  `customer-${runId}@example.test`,
];
let farmerOneId;
let farmerTwoId;
let adminId;
let customerId;
let farmerOneCookies;
let farmerTwoCookies;
let customerCookies;
let adminCookies;
let csrfOne;
let csrfCustomer;
let csrfAdmin;
let productId;

function cookiesFrom(response) {
  return response.headers["set-cookie"].map((cookie) => cookie.split(";")[0]);
}

function cookieValue(cookies, name) {
  return cookies.find((cookie) => cookie.startsWith(`${name}=`))?.slice(name.length + 1);
}

function farmBody(name = "Phase 4 Test Farm") {
  return {
    name,
    description: "Test farm profile",
    address: {
      line1: "3 Dairy Road",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
    },
    location: { type: "Point", coordinates: [73.8567, 18.5204] },
    cowCount: 4,
    buffaloCount: 2,
  };
}

function productBody(milkType = "cow", name = "Test Milk") {
  return {
    milkType,
    name,
    description: "Phase 4 test listing",
    pricePaise: 6800,
    dailyQuantityLitres: 20,
    isAvailable: true,
  };
}

before(async () => {
  await connectDatabase();
  const [admin, farmerTwo, customer] = await User.create([
    {
      name: "Phase 4 Admin",
      email: emails[2],
      passwordHash: await bcrypt.hash("phase4-admin-test-password", 12),
      role: "admin",
    },
    {
      name: "Phase 4 Other Farmer",
      email: emails[1],
      passwordHash: await bcrypt.hash("phase4-farmer-test-password", 12),
      role: "farmer",
    },
    {
      name: "Phase 4 Customer",
      email: emails[3],
      passwordHash: await bcrypt.hash("phase4-customer-test-password", 12),
      role: "customer",
    },
  ]);
  adminId = admin._id;
  farmerTwoId = farmerTwo._id;
  customerId = customer._id;

  const registeredFarmer = await request(appServer)
    .post("/api/v1/auth/register")
    .send({
      name: "Phase 4 Farmer One",
      email: emails[0],
      password: "phase4-farmer-one-test-password",
      role: "farmer",
    });
  assert.equal(registeredFarmer.status, 201);
  farmerOneCookies = cookiesFrom(registeredFarmer);
  csrfOne = cookieValue(farmerOneCookies, "farm2home_csrf");
  farmerOneId = (await User.findOne({ email: emails[0] }))._id;

  const secondLogin = await request(appServer)
    .post("/api/v1/auth/login")
    .send({ email: emails[1], password: "phase4-farmer-test-password" });
  assert.equal(secondLogin.status, 200);
  farmerTwoCookies = cookiesFrom(secondLogin);

  const customerLogin = await request(appServer)
    .post("/api/v1/auth/login")
    .send({ email: emails[3], password: "phase4-customer-test-password" });
  assert.equal(customerLogin.status, 200);
  customerCookies = cookiesFrom(customerLogin);
  csrfCustomer = cookieValue(customerCookies, "farm2home_csrf");

  const adminLogin = await request(appServer)
    .post("/api/v1/admin/auth/login")
    .send({ email: emails[2], password: "phase4-admin-test-password" });
  assert.equal(adminLogin.status, 200);
  adminCookies = cookiesFrom(adminLogin);
  csrfAdmin = cookieValue(adminCookies, "farm2home_csrf");
});

test("farmer endpoints reject authenticated customers", async () => {
  const overview = await request(appServer)
    .get("/api/v1/farmer/me")
    .set("Cookie", customerCookies);
  assert.equal(overview.status, 403);

  const farm = await request(appServer)
    .get("/api/v1/farms/me")
    .set("Cookie", customerCookies);
  assert.equal(farm.status, 403);

  const profileWrite = await request(appServer)
    .patch("/api/v1/farmer/me")
    .set("Cookie", customerCookies)
    .set("x-csrf-token", csrfCustomer)
    .send({ name: "Unauthorized edit" });
  assert.equal(profileWrite.status, 403);
});

test("farmer can update own profile through the farmer API", async () => {
  const response = await request(appServer)
    .patch("/api/v1/farmer/me")
    .set("Cookie", farmerOneCookies)
    .set("x-csrf-token", csrfOne)
    .send({ phone: "9876543210" });
  assert.equal(response.status, 200);
  assert.equal(response.body.user.phone, "9876543210");
});

after(async () => {
  try {
    const userIds = [farmerOneId, farmerTwoId, adminId, customerId].filter(Boolean);
    const orderIds = await Order.find({
      $or: [{ farmer: { $in: userIds } }, { customer: { $in: userIds } }],
    }).distinct("_id");
    await Delivery.deleteMany({ order: { $in: orderIds } });
    await Order.deleteMany({ $or: [{ farmer: { $in: userIds } }, { customer: { $in: userIds } }] });
    await Product.deleteMany({ farmer: { $in: userIds } });
    await Farm.deleteMany({ farmer: { $in: userIds } });
    await RefreshSession.deleteMany({ user: { $in: userIds } });
    await User.deleteMany({ email: { $in: emails } });
  } finally {
    await new Promise((resolve, reject) => {
      appServer.close((error) => (error ? reject(error) : resolve()));
    });
    await disconnectDatabase();
  }
  assert.equal(mongoose.connection.readyState, 0);
});

test("farmer creates farm and separate cow/buffalo products", async () => {
  const farmResponse = await request(appServer)
    .put("/api/v1/farms/me")
    .set("Cookie", farmerOneCookies)
    .set("x-csrf-token", csrfOne)
    .send(farmBody());

  assert.equal(farmResponse.status, 200);
  assert.equal(farmResponse.body.farm.verificationStatus, "pending");
  const cowResponse = await request(appServer)
    .post("/api/v1/farmer/me/products")
    .set("Cookie", farmerOneCookies)
    .set("x-csrf-token", csrfOne)
    .send(productBody());
  assert.equal(cowResponse.status, 201);
  assert.equal(cowResponse.body.product.availableQuantityLitres, 0);
  productId = cowResponse.body.product._id;

  const buffaloResponse = await request(appServer)
    .post("/api/v1/farmer/me/products")
    .set("Cookie", farmerOneCookies)
    .set("x-csrf-token", csrfOne)
    .send(productBody("buffalo", "Buffalo Milk"));
  assert.equal(buffaloResponse.status, 201);

  const listings = await request(appServer)
    .get("/api/v1/farmer/me/products")
    .set("Cookie", farmerOneCookies);
  assert.equal(listings.status, 200);
  assert.deepEqual(
    listings.body.products.map(({ milkType }) => milkType).sort(),
    ["buffalo", "cow"],
  );
});

test("farmer product writes are owner-scoped and quantities are validated", async () => {
  const forbidden = await request(appServer)
    .patch(`/api/v1/farmer/me/products/${productId}`)
    .set("Cookie", farmerTwoCookies)
    .set("x-csrf-token", cookieValue(farmerTwoCookies, "farm2home_csrf"))
    .send({ pricePaise: 1 });
  assert.equal(forbidden.status, 404);

  const excessStock = await request(appServer)
    .post("/api/v1/farmer/me/products")
    .set("Cookie", farmerOneCookies)
    .set("x-csrf-token", csrfOne)
    .send({ ...productBody(), availableQuantityLitres: 21 });
  assert.equal(excessStock.status, 400);

  const updated = await request(appServer)
    .patch(`/api/v1/farmer/me/products/${productId}`)
    .set("Cookie", farmerOneCookies)
    .set("x-csrf-token", csrfOne)
    .send({ pricePaise: 7000 });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.product.pricePaise, 7000);

  const manualStockUpdate = await request(appServer)
    .patch(`/api/v1/farmer/me/products/${productId}`)
    .set("Cookie", farmerOneCookies)
    .set("x-csrf-token", csrfOne)
    .send({ availableQuantityLitres: 10 });
  assert.equal(manualStockUpdate.status, 400);
  assert.equal((await Product.findById(productId)).availableQuantityLitres, 0);
});

test("admin decisions are audited and farmer edits return farm to pending", async () => {
  const approved = await request(appServer)
    .post(`/api/v1/admin/farmers/${farmerOneId}/approve`)
    .set("Cookie", adminCookies)
    .set("x-csrf-token", csrfAdmin)
    .send({ reviewNote: "Documents reviewed" });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.farm.verificationStatus, "approved");
  assert.equal(approved.body.farm.reviewedBy, adminId.toString());

  const rejected = await request(appServer)
    .post(`/api/v1/admin/farmers/${farmerTwoId}/reject`)
    .set("Cookie", adminCookies)
    .set("x-csrf-token", csrfAdmin)
    .send({ reviewNote: "Missing farm documents" });
  assert.equal(rejected.status, 404);

  const edited = await request(appServer)
    .put("/api/v1/farms/me")
    .set("Cookie", farmerOneCookies)
    .set("x-csrf-token", csrfOne)
    .send(farmBody("Updated Test Farm"));
  assert.equal(edited.status, 200);
  assert.equal(edited.body.farm.verificationStatus, "pending");
  assert.equal(edited.body.farm.reviewedBy, undefined);
});

test("farmer sales summarizes only completed order earnings", async () => {
  await Order.create({
    customer: customerId,
    farmer: farmerOneId,
    deliveryAddress: {
      recipientName: "Phase 4 Customer",
      phone: "9876543210",
      line1: "4 Test Street",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
    },
    items: [
      {
        product: productId,
        farmer: farmerOneId,
        productName: "Test Milk",
        milkType: "cow",
        quantityLitres: 1,
        unitPricePaise: 7000,
        lineTotalPaise: 7000,
      },
    ],
    subtotalPaise: 7000,
    totalPaise: 7000,
    paymentMethod: "cod",
    paymentStatus: "paid",
    status: "Delivered",
  });

  const response = await request(appServer)
    .get("/api/v1/farmer/me/sales?period=daily")
    .set("Cookie", farmerOneCookies);
  assert.equal(response.status, 200);
  assert.equal(response.body.summary.completedOrders, 1);
  assert.equal(response.body.summary.salesPaise, 7000);

  const invalidPeriod = await request(appServer)
    .get("/api/v1/farmer/me/sales?period=yearly")
    .set("Cookie", farmerOneCookies);
  assert.equal(invalidPeriod.status, 400);
});
