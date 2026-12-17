import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import * as authService from "./services/authService.js";
import * as adminService from "./services/adminService.js";

vi.mock("./services/authService.js", () => ({
  getCurrentUser: vi.fn(), login: vi.fn(), logout: vi.fn(), refreshSession: vi.fn(),
  register: vi.fn(), updateProfile: vi.fn(),
}));
vi.mock("./services/adminService.js", () => ({
  listAdminFarms: vi.fn(), reviewAdminFarm: vi.fn(), listAdminProducts: vi.fn(),
  setAdminProductAvailability: vi.fn(), listAdminQualityReports: vi.fn(),
  reviewAdminQualityReport: vi.fn(), createAdminDeliveryPartner: vi.fn(),
}));

const admin = { id: "admin-1", name: "Test Admin", email: "admin@example.test", role: "admin", status: "active", addresses: [] };
const customer = { ...admin, id: "customer-1", role: "customer" };
const farm = {
  _id: "farm-1", name: "Willow Dairy", description: "Family dairy farm",
  address: { line1: "8 Milk Road", city: "Pune", state: "Maharashtra", postalCode: "411001" },
  location: { coordinates: [73.85, 18.52] }, cowCount: 4, buffaloCount: 2,
  verificationStatus: "pending", farmer: { _id: "farmer-1", name: "Mira Farmer", email: "mira@example.test", phone: "9876543210" },
};

function unauthorized() { return { response: { status: 401 } }; }
function renderApp(path = "/admin/farms") {
  return render(<MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AuthProvider><App /></AuthProvider></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  authService.getCurrentUser.mockRejectedValue(unauthorized());
  authService.refreshSession.mockRejectedValue(unauthorized());
  adminService.listAdminFarms.mockResolvedValue([farm]);
  adminService.reviewAdminFarm.mockResolvedValue({ ...farm, verificationStatus: "approved" });
  adminService.listAdminProducts.mockResolvedValue([]);
  adminService.listAdminQualityReports.mockResolvedValue([]);
});
afterEach(cleanup);

describe("admin dashboard access and farm review", () => {
  it("redirects an unauthenticated visitor to sign in without loading admin data", async () => {
    renderApp();
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy();
    expect(adminService.listAdminFarms).not.toHaveBeenCalled();
  });

  it("blocks a customer from admin pages and does not request admin data", async () => {
    authService.getCurrentUser.mockResolvedValue(customer);
    renderApp();
    expect(await screen.findByText("Your account is not permitted to open that page.")).toBeTruthy();
    expect(adminService.listAdminFarms).not.toHaveBeenCalled();
  });

  it("approves a farm and refreshes its displayed status", async () => {
    authService.getCurrentUser.mockResolvedValue(admin);
    adminService.listAdminFarms
      .mockResolvedValueOnce([farm])
      .mockResolvedValueOnce([{ ...farm, verificationStatus: "approved" }]);
    renderApp();
    expect(await screen.findByRole("heading", { name: "Farm verification" })).toBeTruthy();
    expect(await screen.findByText("Willow Dairy")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Approve farm" }));
    await waitFor(() => expect(adminService.reviewAdminFarm).toHaveBeenCalledWith("farmer-1", "approved", undefined));
    expect(await screen.findByRole("status")).toBeTruthy();
    await waitFor(() => expect(adminService.listAdminFarms).toHaveBeenCalledTimes(2));
  });

  it("requires a rejection reason and persists a valid rejection through the existing API", async () => {
    authService.getCurrentUser.mockResolvedValue(admin);
    adminService.listAdminFarms
      .mockResolvedValueOnce([farm])
      .mockResolvedValueOnce([{ ...farm, verificationStatus: "rejected", reviewNote: "Missing farm documents" }]);
    renderApp();
    await screen.findByText("Willow Dairy");
    fireEvent.click(screen.getByRole("button", { name: "Reject farm" }));
    expect((await screen.findByRole("alert")).textContent).toContain("A reason is required");
    expect(adminService.reviewAdminFarm).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Review note/), { target: { value: "Missing farm documents" } });
    fireEvent.click(screen.getByRole("button", { name: "Reject farm" }));
    await waitFor(() => expect(adminService.reviewAdminFarm).toHaveBeenCalledWith("farmer-1", "rejected", "Missing farm documents"));
    expect(await screen.findByText("Willow Dairy was rejected.")).toBeTruthy();
    await waitFor(() => expect(adminService.listAdminFarms).toHaveBeenCalledTimes(2));
  });

  it("shows backend errors when farm data cannot be loaded", async () => {
    authService.getCurrentUser.mockResolvedValue(admin);
    adminService.listAdminFarms.mockRejectedValue({ response: { data: { error: { message: "Farm review service is unavailable" } } } });
    renderApp();
    expect((await screen.findByRole("alert")).textContent).toContain("Farm review service is unavailable");
  });

  it("shows API rejection errors without pretending the farm was reviewed", async () => {
    authService.getCurrentUser.mockResolvedValue(admin);
    adminService.reviewAdminFarm.mockRejectedValue({ response: { data: { error: { message: "Farm profile was not found" } } } });
    renderApp();
    await screen.findByText("Willow Dairy");
    fireEvent.click(screen.getByRole("button", { name: "Approve farm" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Farm profile was not found");
    expect(adminService.listAdminFarms).toHaveBeenCalledOnce();
  });
});
