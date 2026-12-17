import { api } from "./api.js";

export async function listAdminFarms() {
  const response = await api.get("/admin/farmers");
  return response.data.farmers;
}

export async function reviewAdminFarm(farmerId, decision, reviewNote) {
  const path = decision === "approved" ? "approve" : "reject";
  const response = await api.post(`/admin/farmers/${farmerId}/${path}`, {
    ...(reviewNote ? { reviewNote } : {}),
  });
  return response.data.farm;
}

export async function listAdminProducts() {
  const response = await api.get("/admin/products");
  return response.data.products;
}

export async function setAdminProductAvailability(productId, isAvailable) {
  const response = await api.patch(`/admin/products/${productId}/status`, { isAvailable });
  return response.data.product;
}

export async function listAdminQualityReports() {
  const response = await api.get("/admin/quality-reports");
  return response.data.reports;
}

export async function reviewAdminQualityReport(reportId, decision, reviewNote) {
  const path = decision === "verified" ? "verify" : "reject";
  const response = await api.post(`/admin/quality-reports/${reportId}/${path}`, {
    ...(reviewNote ? { reviewNote } : {}),
  });
  return response.data.report;
}

export async function createAdminDeliveryPartner(fields) {
  const response = await api.post("/admin/delivery-partners", fields);
  return response.data.user;
}
