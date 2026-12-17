import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import bcrypt from "bcrypt";
import request from "supertest";

process.env.JWT_ACCESS_SECRET ??= "delivery-test-access-secret-012345678901234567890";
process.env.JWT_REFRESH_SECRET ??= "delivery-test-refresh-secret-012345678901234567890";

const [{ default: app }, database, models] = await Promise.all([
  import("../../app.js"),
  import("../../config/database.js"),
  import("../../models/index.js"),
]);

const { connectDatabase, disconnectDatabase } = database;
const { RefreshSession, User } = models;
const appServer = app.listen(0);
const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const adminEmail = `delivery-admin-${runId}@example.test`;
const customerEmail = `delivery-customer-${runId}@example.test`;
const partnerEmail = `delivery-partner-${runId}@example.test`;
const adminPassword = "delivery-admin-test-password";
const customerPassword = "delivery-customer-test-password";
const partnerPassword = "delivery-partner-test-password";
let admin;
let customer;
let adminCookies;
let customerCookies;
let adminCsrf;

function cookiesFrom(response) {
  return response.headers["set-cookie"].map((cookie) => cookie.split(";")[0]);
}

function cookieValue(cookies, name) {
  return cookies.find((cookie) => cookie.startsWith(`${name}=`))?.slice(name.length + 1);
}

function partnerPayload(email = partnerEmail) {
  return {
    name: "Integration Test Delivery Partner",
    email,
    password: partnerPassword,
  };
}

function adminRequest() {
  return request(appServer)
    .post("/api/v1/admin/delivery-partners")
    .set("Cookie", adminCookies)
    .set("x-csrf-token", adminCsrf);
}

before(async () => {
  await connectDatabase();
  [admin, customer] = await User.create([
    {
      name: "Delivery Test Admin",
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPassword, 12),
      role: "admin",
    },
    {
      name: "Delivery Test Customer",
      email: customerEmail,
      passwordHash: await bcrypt.hash(customerPassword, 12),
      role: "customer",
    },
  ]);

  const [adminLogin, customerLogin] = await Promise.all([
    request(appServer)
      .post("/api/v1/admin/auth/login")
      .send({ email: adminEmail, password: adminPassword }),
    request(appServer)
      .post("/api/v1/auth/login")
      .send({ email: customerEmail, password: customerPassword }),
  ]);
  assert.equal(adminLogin.status, 200);
  assert.equal(customerLogin.status, 200);
  adminCookies = cookiesFrom(adminLogin);
  customerCookies = cookiesFrom(customerLogin);
  adminCsrf = cookieValue(adminCookies, "farm2home_csrf");
});

after(async () => {
  try {
    const createdUsers = [admin?._id, customer?._id].filter(Boolean);
    const createdPartner = await User.findOne({ email: partnerEmail }).select("_id");
    if (createdPartner) createdUsers.push(createdPartner._id);
    if (createdUsers.length) {
      await RefreshSession.deleteMany({ user: { $in: createdUsers } });
      await User.deleteMany({ _id: { $in: createdUsers } });
    }
  } finally {
    await new Promise((resolve, reject) => {
      appServer.close((error) => (error ? reject(error) : resolve()));
    });
    await disconnectDatabase();
  }
});

test("authenticated admin creates a delivery partner with safe response details", async () => {
  const response = await adminRequest().send(partnerPayload());

  assert.equal(response.status, 201);
  assert.deepEqual(response.body.user, {
    id: response.body.user.id,
    name: "Integration Test Delivery Partner",
    email: partnerEmail,
    role: "delivery",
    status: "active",
  });
  assert.ok(response.body.user.id);
  assert.equal("password" in response.body.user, false);
  assert.equal("passwordHash" in response.body.user, false);
  assert.equal(JSON.stringify(response.body).includes(partnerPassword), false);

  const storedPartner = await User.findOne({ email: partnerEmail }).select("+passwordHash");
  assert.ok(storedPartner);
  assert.equal(storedPartner.role, "delivery");
  assert.notEqual(storedPartner.passwordHash, partnerPassword);
  assert.equal(await bcrypt.compare(partnerPassword, storedPartner.passwordHash), true);
});

test("duplicate delivery partner email returns HTTP 409", async () => {
  const response = await adminRequest().send(partnerPayload());

  assert.equal(response.status, 409);
  assert.equal(response.body.error.message, "A record with these details already exists");
});

test("unauthenticated user cannot create a delivery partner", async () => {
  const response = await request(appServer)
    .post("/api/v1/admin/delivery-partners")
    .send(partnerPayload(`unauthenticated-${runId}@example.test`));

  assert.equal(response.status, 401);
  assert.equal(response.body.error.message, "Authentication is required");
});

test("non-admin user cannot create a delivery partner", async () => {
  const response = await request(appServer)
    .post("/api/v1/admin/delivery-partners")
    .set("Cookie", customerCookies)
    .set("x-csrf-token", cookieValue(customerCookies, "farm2home_csrf"))
    .send(partnerPayload(`non-admin-${runId}@example.test`));

  assert.equal(response.status, 403);
});

test("invalid delivery partner input is rejected", async () => {
  const response = await adminRequest().send({
    ...partnerPayload(`invalid-${runId}@example.test`),
    password: "short",
  });

  assert.equal(response.status, 400);
  assert.match(response.body.error.message, /12/);
  assert.equal(await User.exists({ email: `invalid-${runId}@example.test` }), null);
});
