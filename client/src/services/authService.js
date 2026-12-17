import { api } from "./api.js";

export async function login(credentials) {
  const response = await api.post("/auth/login", credentials);
  return response.data.user;
}

export async function register(fields) {
  const response = await api.post("/auth/register", fields);
  return response.data.user;
}

export async function getCurrentUser() {
  const response = await api.get("/auth/me");
  return response.data.user;
}

export async function refreshSession() {
  const response = await api.post("/auth/refresh");
  return response.data.user;
}

export async function logout() {
  await api.post("/auth/logout");
}

export async function updateProfile(fields) {
  const response = await api.patch("/users/me", fields);
  return response.data.user;
}
