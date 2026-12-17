import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";

const [{ default: app }, database, models] = await Promise.all([
  import("../../app.js"),
  import("../../config/database.js"),
  import("../../models/index.js"),
]);

const { connectDatabase, disconnectDatabase } = database;
const { Farm, Product, User } = models;
const appServer = app.listen(0);
const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const farmerOneEmail = `catalog-one-${runId}@example.test`;
const farmerTwoEmail = `catalog-two-${runId}@example.test`;
let farmerOneId;
let farmerTwoId;
let approvedFarmId;
let pendingFarmId;
let approvedProductId;

async function createFarm(farmer, name, status, coordinates) {
  return Farm.create({
    farmer,
    name,
    description: `${name} information`,
    address: {
      line1: "5 Catalog Road",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
    },
    location: { type: "Point", coordinates },
    cowCount: 3,
    buffaloCount: 2,
    verificationStatus: status,
  });
}

async function createProduct({ farmer, farm, name, milkType, available, price, isAvailable = true }) {
  return Product.create({
    farmer,
    farm,
    name,
    description: `${name} description`,
    milkType,
    pricePaise: price,
    dailyQuantityLitres: 15,
    availableQuantityLitres: available,
    isAvailable,
  });
}

before(async () => {
  await connectDatabase();
  await Promise.all([User.init(), Farm.init(), Product.init()]);
  const [farmerOne, farmerTwo] = await User.create([
    {
      name: "Meadow Dairy",
      email: farmerOneEmail,
      passwordHash: "test-hash",
      role: "farmer",
    },
    {
      name: "Hilltop Dairy",
      email: farmerTwoEmail,
      passwordHash: "test-hash",
      role: "farmer",
    },
  ]);
  farmerOneId = farmerOne._id;
  farmerTwoId = farmerTwo._id;
  const [approvedFarm, pendingFarm] = await Promise.all([
    createFarm(farmerOneId, "Meadow Farm", "approved", [73.8567, 18.5204]),
    createFarm(farmerTwoId, "Hilltop Farm", "pending", [73.86, 18.52]),
  ]);
  approvedFarmId = approvedFarm._id;
  pendingFarmId = pendingFarm._id;
  const [approvedProduct] = await Promise.all([
    createProduct({
      farmer: farmerOneId,
      farm: approvedFarmId,
      name: "Fresh Cow Milk",
      milkType: "cow",
      available: 8,
      price: 6500,
    }),
    createProduct({
      farmer: farmerTwoId,
      farm: pendingFarmId,
      name: "Unverified Farm Milk",
      milkType: "cow",
      available: 10,
      price: 4000,
    }),
    createProduct({
      farmer: farmerOneId,
      farm: approvedFarmId,
      name: "Unavailable Buffalo Milk",
      milkType: "buffalo",
      available: 0,
      price: 8000,
    }),
    createProduct({
      farmer: farmerOneId,
      farm: approvedFarmId,
      name: "Deactivated Milk",
      milkType: "cow",
      available: 10,
      price: 6000,
      isAvailable: false,
    }),
  ]);
  approvedProductId = approvedProduct._id;
});

after(async () => {
  try {
    await Product.deleteMany({ farmer: { $in: [farmerOneId, farmerTwoId] } });
    await Farm.deleteMany({ farmer: { $in: [farmerOneId, farmerTwoId] } });
    await User.deleteMany({ email: { $in: [farmerOneEmail, farmerTwoEmail] } });
  } finally {
    await new Promise((resolve, reject) => {
      appServer.close((error) => (error ? reject(error) : resolve()));
    });
    await disconnectDatabase();
  }
  assert.equal(mongoose.connection.readyState, 0);
});

test("catalog filters expose only available products from approved active farms", async () => {
  const response = await request(appServer)
    .get("/api/v1/products")
    .query({
      milkType: "cow",
      minPricePaise: 5000,
      maxPricePaise: 7000,
      q: "Meadow Dairy",
      page: 1,
      limit: 5,
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.pagination.total, 1);
  assert.equal(response.body.products[0]._id, approvedProductId.toString());
  assert.equal(response.body.products[0].farmer.name, "Meadow Dairy");
  assert.equal(response.body.products[0].farm.verificationStatus, "approved");
});

test("location, city, and farmer search filters return approved results", async () => {
  const nearby = await request(appServer)
    .get("/api/v1/products")
    .query({ longitude: 73.8567, latitude: 18.5204, radiusKm: 5 });
  assert.equal(nearby.status, 200);
  assert.equal(nearby.body.pagination.total, 1);

  const farmers = await request(appServer)
    .get("/api/v1/farmers")
    .query({ q: "Meadow", city: "Pune", longitude: 73.8567, latitude: 18.5204 });
  assert.equal(farmers.status, 200);
  assert.equal(farmers.body.farmers.length, 1);
  assert.equal(farmers.body.farmers[0].farmer.name, "Meadow Dairy");
});

test("farm and farmer details hide pending farms and include available products", async () => {
  const farm = await request(appServer).get(`/api/v1/farms/${approvedFarmId}`);
  assert.equal(farm.status, 200);
  assert.equal(farm.body.farm.name, "Meadow Farm");

  const pending = await request(appServer).get(`/api/v1/farms/${pendingFarmId}`);
  assert.equal(pending.status, 404);

  const farmer = await request(appServer).get(`/api/v1/farmers/${farmerOneId}`);
  assert.equal(farmer.status, 200);
  assert.equal(farmer.body.products.length, 1);
  assert.equal(farmer.body.products[0]._id, approvedProductId.toString());

  const malformedId = await request(appServer).get("/api/v1/products/not-an-id");
  assert.equal(malformedId.status, 400);
});

test("catalog rejects invalid filters and incomplete coordinates", async () => {
  const invalidPrices = await request(appServer)
    .get("/api/v1/products")
    .query({ minPricePaise: 9000, maxPricePaise: 1000 });
  assert.equal(invalidPrices.status, 400);

  const incompleteLocation = await request(appServer)
    .get("/api/v1/products")
    .query({ longitude: 73.8567 });
  assert.equal(incompleteLocation.status, 400);
});
