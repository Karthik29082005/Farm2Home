import { api } from "./api.js";

export async function listProducts(params = {}) {
  const response = await api.get("/products", { params });
  return response.data;
}

export async function getProduct(productId) {
  const response = await api.get(`/products/${productId}`);
  return response.data.product;
}

export async function getFarmer(farmerId) {
  const response = await api.get(`/farmers/${farmerId}`);
  return response.data;
}

export async function getCart() {
  const response = await api.get("/customer/cart");
  return response.data.cart;
}

export async function addCartItem(productId, quantityLitres) {
  const response = await api.post("/customer/cart/items", { productId, quantityLitres });
  return response.data.cart;
}

export async function updateCartItem(productId, quantityLitres) {
  const response = await api.patch(`/customer/cart/items/${productId}`, { quantityLitres });
  return response.data.cart;
}

export async function removeCartItem(productId) {
  const response = await api.delete(`/customer/cart/items/${productId}`);
  return response.data.cart;
}
