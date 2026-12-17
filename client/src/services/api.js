import axios from "axios";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:5000/api/v1";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { Accept: "application/json" },
});

function csrfToken() {
  if (typeof document === "undefined") return undefined;
  const cookie = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith("farm2home_csrf="));
  return cookie?.slice("farm2home_csrf=".length);
}

api.interceptors.request.use((config) => {
  if (!SAFE_METHODS.has(config.method?.toUpperCase() ?? "GET")) {
    const token = csrfToken();
    if (token) config.headers["X-CSRF-Token"] = token;
  }
  return config;
});

export function getApiErrorMessage(error) {
  return (
    error.response?.data?.error?.message ??
    (error.request
      ? "Farm2Home could not be reached. Check that the backend is running."
      : "The request could not be completed.")
  );
}
