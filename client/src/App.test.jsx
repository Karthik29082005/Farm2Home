import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import ProtectedRoute from "./routes/ProtectedRoute.jsx";
import * as authService from "./services/authService.js";

vi.mock("./services/authService.js", () => ({
  getCurrentUser: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  refreshSession: vi.fn(),
  register: vi.fn(),
  updateProfile: vi.fn(),
}));

const customer = {
  id: "customer-1",
  name: "Test Customer",
  email: "customer@example.test",
  role: "customer",
  status: "active",
  phone: "",
  addresses: [],
};

function unauthorized() {
  return { response: { status: 401 } };
}

function renderApp(path = "/") {
  return render(
    <StrictMode>
      <MemoryRouter
        initialEntries={[path]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    </StrictMode>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  authService.getCurrentUser.mockRejectedValue(unauthorized());
  authService.refreshSession.mockRejectedValue(unauthorized());
});
afterEach(cleanup);

describe("Farm2Home landing page", () => {
  it("introduces the marketplace", () => {
    renderApp();

    expect(
      screen.getByRole("heading", {
        name: "Fresh dairy, directly from local farms.",
      }),
    ).toBeTruthy();
  });
});

describe("authentication and protected routes", () => {
  it("sends unauthenticated visitors to sign in before showing the account", async () => {
    renderApp("/account");

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy();
    expect(authService.getCurrentUser).toHaveBeenCalledOnce();
    expect(authService.refreshSession).toHaveBeenCalledOnce();
  });

  it("restores a valid session using the refresh endpoint", async () => {
    authService.refreshSession.mockResolvedValue({ ...customer, role: "farmer" });
    renderApp("/account");

    expect(await screen.findByRole("heading", { name: "Your account" })).toBeTruthy();
    expect(screen.getAllByText("Farmer").length).toBeGreaterThan(0);
  });

  it("submits login credentials and opens the authenticated account", async () => {
    authService.login.mockResolvedValue(customer);
    renderApp("/login");

    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: customer.email },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-test-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Your account" })).toBeTruthy();
    expect(authService.login).toHaveBeenCalledWith({
      email: customer.email,
      password: "correct-test-password",
    });
  });

  it("revokes the server session when signing out", async () => {
    authService.getCurrentUser.mockResolvedValue(customer);
    authService.logout.mockResolvedValue(undefined);
    renderApp("/account");

    await screen.findByRole("heading", { name: "Your account" });
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("heading", { name: "Fresh dairy, directly from local farms." })).toBeTruthy();
    expect(authService.logout).toHaveBeenCalledOnce();
  });

  it("registers only customer or farmer accounts through the public form", async () => {
    authService.register.mockResolvedValue({ ...customer, role: "farmer" });
    renderApp("/register");

    expect(screen.queryByRole("option", { name: "Admin" })).toBeNull();
    expect(screen.queryByRole("option", { name: "Delivery Partner" })).toBeNull();
    fireEvent.change(await screen.findByLabelText("Full name"), {
      target: { value: "Test Farmer" },
    });
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "farmer@example.test" },
    });
    fireEvent.change(await screen.findByLabelText(/Password/), {
      target: { value: "long-enough-test-password" },
    });
    fireEvent.change(await screen.findByLabelText("Account type"), {
      target: { value: "farmer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { name: "Your account" })).toBeTruthy();
    expect(authService.register).toHaveBeenCalledWith({
      name: "Test Farmer",
      email: "farmer@example.test",
      password: "long-enough-test-password",
      role: "farmer",
    });
  });

  it("denies a customer access to an admin-only route", async () => {
    authService.getCurrentUser.mockResolvedValue(customer);
    render(
      <MemoryRouter
        initialEntries={["/admin"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
              <Route path="/admin" element={<p>Admin-only data</p>} />
            </Route>
            <Route path="/forbidden" element={<p>Access denied</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Access denied")).toBeTruthy();
    expect(screen.queryByText("Admin-only data")).toBeNull();
  });

  it("denies a customer access to the farmer dashboard", async () => {
    authService.getCurrentUser.mockResolvedValue(customer);
    renderApp("/farmer");

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Your account is not permitted to open that page.",
    );
    expect(screen.queryByRole("heading", { name: /Welcome,/ })).toBeNull();
  });

  it("updates account profile through the authenticated API", async () => {
    authService.getCurrentUser.mockResolvedValue(customer);
    authService.updateProfile.mockResolvedValue({ ...customer, name: "Updated Customer" });
    renderApp("/account");

    fireEvent.change(await screen.findByLabelText("Full name"), {
      target: { value: "Updated Customer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));

    await waitFor(() => {
      expect(authService.updateProfile).toHaveBeenCalledWith({
        name: "Updated Customer",
        phone: "",
      });
    });
    expect((await screen.findByRole("status")).textContent).toContain(
      "Your profile has been updated.",
    );
  });

  it("sends an empty phone value when clearing the profile phone number", async () => {
    const customerWithPhone = { ...customer, phone: "9876543210" };
    authService.getCurrentUser.mockResolvedValue(customerWithPhone);
    authService.updateProfile.mockResolvedValue({ ...customerWithPhone, phone: undefined });
    renderApp("/account");

    fireEvent.change(await screen.findByLabelText("Phone"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));

    await waitFor(() => {
      expect(authService.updateProfile).toHaveBeenCalledWith({
        name: customerWithPhone.name,
        phone: "",
      });
    });
  });
});
