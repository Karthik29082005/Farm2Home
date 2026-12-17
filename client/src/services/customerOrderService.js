import { api } from "./api.js";

export async function listCustomerOrders() {
  const response = await api.get("/customer/orders");
  return response.data.orders;
}

export async function getCustomerOrder(orderId) {
  const response = await api.get(`/customer/orders/${orderId}`);
  return response.data.order;
}

export async function getOrderTraceability(orderId) {
  const response = await api.get(`/orders/${orderId}/traceability`);
  return response.data;
}

export async function checkoutCustomerCart({ addressId, paymentMethod }) {
  const response = await api.post("/customer/orders", { addressId, paymentMethod });
  return response.data.orders;
}

export async function createCustomerPaymentOrder(orderId) {
  const response = await api.post(`/customer/orders/${orderId}/payment`);
  return response.data.payment;
}

export async function verifyCustomerPayment(orderId, fields) {
  const response = await api.post(`/customer/orders/${orderId}/payment/verify`, fields);
  return response.data.order;
}

export async function reportCustomerPaymentFailure(orderId, paymentId) {
  const response = await api.post(`/customer/orders/${orderId}/payment/failure`, { razorpay_payment_id: paymentId });
  return response.data.payment;
}

export async function cancelCustomerOrder(orderId) {
  const response = await api.post(`/customer/orders/${orderId}/cancel`, {});
  return response.data.order;
}

export async function listDeliveryAddresses() {
  const response = await api.get("/users/me/addresses");
  return response.data.addresses;
}

export async function createDeliveryAddress(fields) {
  const response = await api.post("/users/me/addresses", fields);
  return response.data.addresses;
}
