import { afterEach, describe, expect, it } from "vitest";
import { updateProfile } from "./authService.js";
import { api } from "./api.js";

const originalAdapter = api.defaults.adapter;

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  document.cookie = "farm2home_csrf=; Max-Age=0; Path=/";
});

describe("API session transport", () => {
  it("sends cookies and the readable CSRF cookie with state-changing requests", async () => {
    let requestConfig;
    document.cookie = "farm2home_csrf=csrf-test-token; Path=/";
    api.defaults.adapter = async (config) => {
      requestConfig = config;
      return {
        data: { ok: true },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    await api.post("/auth/logout");

    expect(requestConfig.withCredentials).toBe(true);
    expect(requestConfig.headers.get("X-CSRF-Token")).toBe("csrf-test-token");
  });

  it("sends an empty phone value to the profile endpoint", async () => {
    let requestConfig;
    api.defaults.adapter = async (config) => {
      requestConfig = config;
      return {
        data: { user: { id: "customer-1" } },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    await updateProfile({ name: "Test Customer", phone: "" });

    expect(requestConfig.url).toBe("/users/me");
    expect(JSON.parse(requestConfig.data)).toEqual({
      name: "Test Customer",
      phone: "",
    });
  });
});
