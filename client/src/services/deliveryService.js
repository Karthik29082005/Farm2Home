import { api } from "./api.js";

export async function listPartnerDeliveries() {
  const response = await api.get("/delivery/me/deliveries");
  return response.data.deliveries;
}

export async function updatePartnerDeliveryStatus(deliveryId, status) {
  const response = await api.patch(`/delivery/me/deliveries/${deliveryId}/status`, { status });
  return response.data.delivery;
}

export async function sendPartnerDeliveryLocation(deliveryId, fields) {
  const response = await api.post(`/delivery/me/deliveries/${deliveryId}/location`, fields);
  return response.data.location;
}

export async function getCustomerDeliveryTracking(orderId) {
  const response = await api.get(`/customer/orders/${orderId}/delivery`);
  return response.data.delivery;
}

export async function listAdminDeliveryAssignments() {
  const response = await api.get("/admin/delivery-assignments");
  return response.data;
}

export async function assignAdminDelivery(orderId, partnerId) {
  const response = await api.post("/admin/delivery-assignments", { orderId, partnerId });
  return response.data.delivery;
}
