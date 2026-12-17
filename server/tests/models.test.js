import assert from "node:assert/strict";
import { test } from "node:test";
import { Farm, MilkBatch, QualityReport, User } from "../models/index.js";

test("user schema rejects an unrecognized role", async () => {
  const user = new User({
    name: "Example Customer",
    email: "customer@example.test",
    passwordHash: "hashed-password",
    role: "superuser",
  });

  await assert.rejects(user.validate(), { name: "ValidationError" });
});

test("farm schema validates GeoJSON coordinate order and bounds", async () => {
  const farm = new Farm({
    farmer: "507f1f77bcf86cd799439011",
    name: "Example Farm",
    address: {
      line1: "1 Farm Road",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
    },
    location: { type: "Point", coordinates: [200, 19] },
  });

  await assert.rejects(farm.validate(), { name: "ValidationError" });
});

test("quality reports start unverified and require submitted results", async () => {
  const report = new QualityReport({
    batch: "507f1f77bcf86cd799439011",
    farmer: "507f1f77bcf86cd799439012",
    testedAt: new Date(),
    testDetails: [{ name: "Example test", value: "Submitted value" }],
  });

  assert.equal(report.status, "submitted");
  await assert.doesNotReject(report.validate());
});

test("milk batches reject negative available inventory", async () => {
  const batch = new MilkBatch({
    batchId: "BATCH-1",
    farmer: "507f1f77bcf86cd799439011",
    farm: "507f1f77bcf86cd799439012",
    product: "507f1f77bcf86cd799439013",
    milkType: "cow",
    collectedAt: new Date(),
    producedLitres: 10,
    availableLitres: -1,
  });

  await assert.rejects(batch.validate(), { name: "ValidationError" });
});
