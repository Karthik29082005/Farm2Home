import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "../../config/database.js";
import app from "../../app.js";
import { Farm, User } from "../../models/index.js";
import { withTransaction } from "../../services/transaction.js";
import request from "supertest";

const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const emails = [];
const appServer = app.listen(0);

function createEmail(label) {
  const email = `phase2-${label}-${runId}@example.test`;
  emails.push(email);
  return email;
}

function farmFields(farmer) {
  return {
    farmer,
    name: "Phase 2 Transaction Farm",
    address: {
      line1: "1 Test Farm Road",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
    },
    location: { type: "Point", coordinates: [73.8567, 18.5204] },
  };
}

before(async () => {
  assert.equal(
    process.env.MONGODB_URI,
    "mongodb://127.0.0.1:27017/farm2home?replicaSet=rs0",
  );
  await connectDatabase();
});

after(async () => {
  try {
    const farmers = await User.find({ email: { $in: emails } }).select("_id");
    const farmerIds = farmers.map(({ _id }) => _id);
    await Farm.deleteMany({ farmer: { $in: farmerIds } });
    await User.deleteMany({ email: { $in: emails } });
    assert.equal(await Farm.countDocuments({ farmer: { $in: farmerIds } }), 0);
    assert.equal(await User.countDocuments({ email: { $in: emails } }), 0);
  } finally {
    await new Promise((resolve, reject) => {
      appServer.close((error) => (error ? reject(error) : resolve()));
    });
    await disconnectDatabase();
  }

  assert.equal(mongoose.connection.readyState, 0);
});

test("connects to rs0 and reports a writable primary", async () => {
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });

  assert.equal(hello.setName, "rs0");
  assert.equal(hello.isWritablePrimary, true);
});

test("reports a clear error when no MongoDB URI is supplied", async () => {
  await assert.rejects(connectDatabase(""), /MONGODB_URI must be configured/);
  assert.equal(mongoose.connection.readyState, 1);
});

test("health endpoint confirms the live database connection", async () => {
  const response = await request(appServer).get("/api/v1/health");

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    status: "ok",
    service: "farm2home-api",
    database: "connected",
  });
});

test("creates and retrieves a MongoDB document", async () => {
  const email = createEmail("crud");
  const created = await User.create({
    name: "Phase 2 CRUD Check",
    email,
    passwordHash: "test-hash-not-a-credential",
    role: "customer",
  });
  const retrieved = await User.findById(created._id);

  assert.ok(retrieved);
  assert.equal(retrieved.email, email);
  assert.equal(retrieved.role, "customer");
  assert.equal(retrieved.passwordHash, undefined);
});

test("commits writes across User and Farm collections", async () => {
  const email = createEmail("commit");
  let farmerId;

  await withTransaction(async (session) => {
    const [farmer] = await User.create(
      [
        {
          name: "Phase 2 Commit Check",
          email,
          passwordHash: "test-hash-not-a-credential",
          role: "farmer",
        },
      ],
      { session },
    );
    farmerId = farmer._id;
    await Farm.create([farmFields(farmer._id)], { session });
  });

  assert.ok(await User.exists({ _id: farmerId }));
  assert.ok(await Farm.exists({ farmer: farmerId }));
});

test("rolls back writes across User and Farm collections on failure", async () => {
  const email = createEmail("rollback");
  let farmerId;

  await assert.rejects(
    withTransaction(async (session) => {
      const [farmer] = await User.create(
        [
          {
            name: "Phase 2 Rollback Check",
            email,
            passwordHash: "test-hash-not-a-credential",
            role: "farmer",
          },
        ],
        { session },
      );
      farmerId = farmer._id;
      await Farm.create([farmFields(farmer._id)], { session });
      throw new Error("Intentional transaction rollback verification");
    }),
    /Intentional transaction rollback verification/,
  );

  assert.equal(await User.exists({ email }), null);
  assert.equal(await Farm.exists({ farmer: farmerId }), null);
});
