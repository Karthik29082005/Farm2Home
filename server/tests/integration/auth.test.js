import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";

process.env.JWT_ACCESS_SECRET ??= "phase3-test-access-secret-012345678901234567890";
process.env.JWT_REFRESH_SECRET ??= "phase3-test-refresh-secret-012345678901234567890";

const [{ default: app }, database, models] = await Promise.all([
  import("../../app.js"),
  import("../../config/database.js"),
  import("../../models/index.js"),
]);

const { connectDatabase, disconnectDatabase } = database;
const { RefreshSession, User } = models;
const appServer = app.listen(0);
const email = `auth-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
const password = "phase3-test-password-strong";
let sessionUserId;

function cookiePairs(setCookieHeaders) {
  return setCookieHeaders.map((cookie) => cookie.split(";")[0]);
}

function cookieValue(cookies, name) {
  return cookies.find((cookie) => cookie.startsWith(`${name}=`))?.slice(name.length + 1);
}

before(async () => {
  await connectDatabase();
});

after(async () => {
  try {
    if (sessionUserId) {
      await RefreshSession.deleteMany({ user: sessionUserId });
      await User.deleteOne({ _id: sessionUserId });
    }
  } finally {
    await new Promise((resolve, reject) => {
      appServer.close((error) => (error ? reject(error) : resolve()));
    });
    await disconnectDatabase();
  }
  assert.equal(mongoose.connection.readyState, 0);
});

test("public registration rejects an attempted admin role", async () => {
  const response = await request(appServer)
    .post("/api/v1/auth/register")
    .send({ name: "Escalation", email, password, role: "admin" });

  assert.equal(response.status, 400);
  assert.equal(await User.exists({ email }), null);
});

test("registers customer, rotates refresh sessions, enforces CSRF, and revokes logout", async () => {
  const registered = await request(appServer)
    .post("/api/v1/auth/register")
    .send({ name: "Auth Test Customer", email, password, role: "customer" });

  assert.equal(registered.status, 201);
  assert.equal(registered.body.user.role, "customer");
  assert.equal("passwordHash" in registered.body.user, false);
  let cookies = cookiePairs(registered.headers["set-cookie"]);
  const initialAccess = cookieValue(cookies, "farm2home_access");
  const initialRefresh = cookieValue(cookies, "farm2home_refresh");
  const csrf = cookieValue(cookies, "farm2home_csrf");
  const user = await User.findOne({ email }).select("+passwordHash");
  sessionUserId = user._id;
  assert.notEqual(user.passwordHash, password);

  const duplicateRegistration = await request(appServer)
    .post("/api/v1/auth/register")
    .send({ name: "Another Name", email, password, role: "customer" });
  assert.equal(duplicateRegistration.status, 409);
  assert.equal(
    duplicateRegistration.body.error.message,
    "A record with these details already exists",
  );
  assert.equal(JSON.stringify(duplicateRegistration.body).includes(email), false);

  const csrfDenied = await request(appServer)
    .patch("/api/v1/users/me")
    .set("Cookie", cookies)
    .send({ name: "No CSRF" });
  assert.equal(csrfDenied.status, 403);

  const profileUpdated = await request(appServer)
    .patch("/api/v1/users/me")
    .set("Cookie", cookies)
    .set("x-csrf-token", csrf)
    .send({ name: "Updated Auth Test Customer" });
  assert.equal(profileUpdated.status, 200);
  assert.equal(profileUpdated.body.user.name, "Updated Auth Test Customer");

  await User.updateOne({ _id: sessionUserId }, { $set: { phone: "9876543210" } });
  const phoneCleared = await request(appServer)
    .patch("/api/v1/users/me")
    .set("Cookie", cookies)
    .set("x-csrf-token", csrf)
    .send({ phone: "" });
  assert.equal(phoneCleared.status, 200);
  assert.equal(phoneCleared.body.user.phone, undefined);
  const storedUser = await User.collection.findOne({ _id: sessionUserId });
  assert.equal("phone" in storedUser, false);

  const deliveryProvisionDenied = await request(appServer)
    .post("/api/v1/admin/delivery-partners")
    .set("Cookie", cookies)
    .set("x-csrf-token", csrf)
    .send({
      name: "Unauthorized Partner",
      email: `delivery-${Date.now()}@example.test`,
      password: "phase3-delivery-test-password",
    });
  assert.equal(deliveryProvisionDenied.status, 403);

  const adminLoginDenied = await request(appServer)
    .post("/api/v1/admin/auth/login")
    .send({ email, password });
  assert.equal(adminLoginDenied.status, 403);
  assert.equal(await RefreshSession.countDocuments({ user: sessionUserId }), 1);

  const profile = await request(appServer)
    .get("/api/v1/users/me")
    .set("Cookie", cookies);
  assert.equal(profile.status, 200);
  assert.equal(profile.body.user.email, email);

  const address = await request(appServer)
    .post("/api/v1/users/me/addresses")
    .set("Cookie", cookies)
    .set("x-csrf-token", csrf)
    .send({
      recipientName: "Auth Test Customer",
      phone: "9876543210",
      line1: "2 Test Street",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
    });
  assert.equal(address.status, 201, JSON.stringify(address.body));
  const addressId = address.body.addresses[0]._id;

  const addressUpdate = await request(appServer)
    .patch(`/api/v1/users/me/addresses/${addressId}`)
    .set("Cookie", cookies)
    .set("x-csrf-token", csrf)
    .send({ label: "Home" });
  assert.equal(addressUpdate.status, 200);
  assert.equal(addressUpdate.body.addresses[0].label, "Home");

  const addressDelete = await request(appServer)
    .delete(`/api/v1/users/me/addresses/${addressId}`)
    .set("Cookie", cookies)
    .set("x-csrf-token", csrf);
  assert.equal(addressDelete.status, 200);
  assert.equal(addressDelete.body.addresses.length, 0);

  const refreshed = await request(appServer)
    .post("/api/v1/auth/refresh")
    .set("Cookie", cookies)
    .set("x-csrf-token", csrf);
  assert.equal(refreshed.status, 200);
  const oldSession = await request(appServer)
    .get("/api/v1/auth/me")
    .set("Cookie", cookies);
  assert.equal(oldSession.status, 401);

  cookies = cookiePairs(refreshed.headers["set-cookie"]);
  const newCsrf = cookieValue(cookies, "farm2home_csrf");
  assert.notEqual(cookieValue(cookies, "farm2home_refresh"), initialRefresh);
  assert.notEqual(cookieValue(cookies, "farm2home_access"), initialAccess);

  const logout = await request(appServer)
    .post("/api/v1/auth/logout")
    .set("Cookie", cookies)
    .set("x-csrf-token", newCsrf);
  assert.equal(logout.status, 204);

  const revokedSession = await request(appServer)
    .get("/api/v1/auth/me")
    .set("Cookie", cookies);
  assert.equal(revokedSession.status, 401);
});

test("invalid credentials return a generic authentication error", async () => {
  const response = await request(appServer)
    .post("/api/v1/auth/login")
    .send({ email, password: "wrong-password-value" });

  assert.equal(response.status, 401);
  assert.equal(response.body.error.message, "Email or password is incorrect");
});

test("admin login is rate limited", async () => {
  const responses = await Promise.all(
    Array.from({ length: 21 }, () =>
      request(appServer).post("/api/v1/admin/auth/login").send({}),
    ),
  );

  assert.ok(responses.some(({ status }) => status === 429));
});
