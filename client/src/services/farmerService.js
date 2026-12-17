import { api } from "./api.js";

export async function getFarmerOverview() {
  const response = await api.get("/farmer/me");
  return response.data;
}

export async function getFarmerFarm() {
  const response = await api.get("/farms/me");
  return response.data.farm;
}

export async function saveFarmerFarm(fields) {
  const response = await api.put("/farms/me", fields);
  return response.data.farm;
}

export async function getFarmerProducts() {
  const response = await api.get("/farmer/me/products");
  return response.data.products;
}

export async function createFarmerProduct(fields) {
  const response = await api.post("/farmer/me/products", fields);
  return response.data.product;
}

export async function updateFarmerProduct(productId, fields) {
  const response = await api.patch(`/farmer/me/products/${productId}`, fields);
  return response.data.product;
}

export async function deactivateFarmerProduct(productId) {
  const response = await api.delete(`/farmer/me/products/${productId}`);
  return response.data.product;
}

export async function getFarmerBatches() {
  const response = await api.get("/farmer/me/batches");
  return response.data.batches;
}

export async function createFarmerBatch(fields) {
  const response = await api.post("/farmer/me/batches", fields);
  return response.data.batch;
}

export async function getFarmerOrders() {
  const response = await api.get("/farmer/me/orders");
  return response.data.orders;
}

export async function updateFarmerOrder(orderId, status, note) {
  const response = await api.patch(`/farmer/me/orders/${orderId}/status`, { status, ...(note ? { note } : {}) });
  return response.data.order;
}

export async function getFarmerSales(period = "daily") {
  const response = await api.get("/farmer/me/sales", { params: { period } });
  return response.data.summary;
}
