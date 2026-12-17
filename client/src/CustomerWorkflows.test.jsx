import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import * as authService from "./services/authService.js";
import * as marketplaceService from "./services/marketplaceService.js";
import * as customerOrderService from "./services/customerOrderService.js";

vi.mock("./services/authService.js", () => ({
  getCurrentUser: vi.fn(), login: vi.fn(), logout: vi.fn(), refreshSession: vi.fn(),
  register: vi.fn(), updateProfile: vi.fn(),
}));
vi.mock("./services/marketplaceService.js", () => ({
  listProducts: vi.fn(), getProduct: vi.fn(), getFarmer: vi.fn(), getCart: vi.fn(),
  addCartItem: vi.fn(), updateCartItem: vi.fn(), removeCartItem: vi.fn(),
}));
vi.mock("./services/customerOrderService.js", () => ({
  listCustomerOrders: vi.fn(), getCustomerOrder: vi.fn(), getOrderTraceability: vi.fn(),
  checkoutCustomerCart: vi.fn(), createCustomerPaymentOrder: vi.fn(), verifyCustomerPayment: vi.fn(), reportCustomerPaymentFailure: vi.fn(), cancelCustomerOrder: vi.fn(),
  listDeliveryAddresses: vi.fn(), createDeliveryAddress: vi.fn(),
}));

const customer = { id: "customer-1", name: "Test Customer", email: "customer@example.test", role: "customer", status: "active", addresses: [] };
const farmerUser = { ...customer, id: "farmer-1", name: "Test Farmer", role: "farmer" };
const product = { _id: "product-1", name: "Farm Cow Milk", milkType: "cow", pricePaise: 6000, availableQuantityLitres: 5, dailyQuantityLitres: 5, isAvailable: true, farmer: { name: "Green Farm" } };
const cart = { items: [{ product, quantityLitres: 1 }] };
const address = { _id: "address-1", recipientName: "Test Customer", phone: "9876543210", line1: "1 Market Road", city: "Pune", state: "Maharashtra", postalCode: "411001" };
const order = { _id: "order-1", farmer: "farmer-1", createdAt: "2026-12-01T10:00:00.000Z", items: [{ product: product._id, productName: product.name, milkType: "cow", quantityLitres: 1, unitPricePaise: 6000, lineTotalPaise: 6000 }], totalPaise: 6000, status: "Confirmed", paymentStatus: "pending", paymentMethod: "cod", deliveryAddress: address };
const onlineOrder = { ...order, _id: "online-order-1", status: "Pending", paymentMethod: "razorpay" };

function renderApp(path, user = customer) {
  authService.getCurrentUser.mockResolvedValue(user);
  return render(<MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AuthProvider><App /></AuthProvider></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  authService.getCurrentUser.mockResolvedValue(customer);
  marketplaceService.getCart.mockResolvedValue(cart);
  marketplaceService.updateCartItem.mockResolvedValue(cart);
  marketplaceService.removeCartItem.mockResolvedValue(cart);
  customerOrderService.listDeliveryAddresses.mockResolvedValue([address]);
  customerOrderService.createDeliveryAddress.mockResolvedValue([address]);
  customerOrderService.checkoutCustomerCart.mockResolvedValue([order]);
  customerOrderService.createCustomerPaymentOrder.mockResolvedValue({ keyId: "rzp_test_public_key", providerOrderId: "provider-order-1", amountPaise: 6000, currency: "INR" });
  customerOrderService.verifyCustomerPayment.mockResolvedValue({ ...onlineOrder, status: "Confirmed", paymentStatus: "paid" });
  customerOrderService.cancelCustomerOrder.mockResolvedValue({ ...onlineOrder, status: "Cancelled", paymentStatus: "cancelled" });
  customerOrderService.listCustomerOrders.mockResolvedValue([order]);
  customerOrderService.getCustomerOrder.mockResolvedValue(order);
  marketplaceService.getFarmer.mockResolvedValue({ farm: { name: "Green Farm", address: { city: "Pune", state: "Maharashtra" }, farmer: { name: "Test Farmer" } } });
  customerOrderService.getOrderTraceability.mockResolvedValue({ items: [] });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete window.Razorpay; delete window.lastRazorpayCheckout; });

describe("customer cart and order pages", () => {
  it("renders cart data and sends quantity changes and removals to the cart API", async () => {
    renderApp("/cart");
    expect(await screen.findByRole("heading", { name: "Farm Cow Milk" })).toBeTruthy();
    expect(screen.getByText("Subtotal and total")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Increase Farm Cow Milk quantity" }));
    await waitFor(() => expect(marketplaceService.updateCartItem).toHaveBeenCalledWith("product-1", 1.1));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(marketplaceService.removeCartItem).toHaveBeenCalledWith("product-1"));
  });

  it("prevents checkout without a saved delivery address", async () => {
    customerOrderService.listDeliveryAddresses.mockResolvedValue([]);
    renderApp("/checkout");
    expect(await screen.findByRole("heading", { name: "Checkout" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Place order" }).disabled).toBe(true);
    expect(customerOrderService.checkoutCustomerCart).not.toHaveBeenCalled();
  });

  it("submits checkout once, uses the supported COD method, and reports payment as pending", async () => {
    renderApp("/checkout");
    const placeOrder = await screen.findByRole("button", { name: "Place order" });
    fireEvent.click(placeOrder);
    fireEvent.click(placeOrder);
    await waitFor(() => expect(customerOrderService.checkoutCustomerCart).toHaveBeenCalledOnce());
    expect(customerOrderService.checkoutCustomerCart).toHaveBeenCalledWith({ addressId: "address-1", paymentMethod: "cod" });
    expect(await screen.findByRole("heading", { name: "Your order is confirmed" })).toBeTruthy();
    expect(screen.getByText(/no online payment was taken or verified/i)).toBeTruthy();
  });

  it("shows backend stock errors when checkout fails", async () => {
    customerOrderService.checkoutCustomerCart.mockRejectedValue({ response: { data: { error: { message: "There is not enough batch inventory for a cart item" } } } });
    renderApp("/checkout");
    fireEvent.click(await screen.findByRole("button", { name: "Place order" }));
    expect((await screen.findByRole("alert")).textContent).toContain("There is not enough batch inventory for a cart item");
  });

  it("starts server-created Razorpay checkout and displays only server-verified success", async () => {
    customerOrderService.checkoutCustomerCart.mockResolvedValue([onlineOrder]);
    class FakeRazorpay {
      constructor(options) { this.options = options; window.lastRazorpayCheckout = this; }
      on() {}
      open() {}
    }
    window.Razorpay = FakeRazorpay;
    renderApp("/checkout");
    fireEvent.click(await screen.findByLabelText(/Razorpay test checkout/));
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    fireEvent.click(await screen.findByRole("button", { name: "Pay securely with Razorpay" }));
    await waitFor(() => expect(window.lastRazorpayCheckout.options.order_id).toBe("provider-order-1"));
    expect(window.lastRazorpayCheckout.options.key).toBe("rzp_test_public_key");
    expect(window.lastRazorpayCheckout.options.amount).toBe(6000);
    expect(customerOrderService.createCustomerPaymentOrder).toHaveBeenCalledWith("online-order-1");
    await window.lastRazorpayCheckout.options.handler({ razorpay_order_id: "provider-order-1", razorpay_payment_id: "payment-1", razorpay_signature: "signed" });
    await waitFor(() => expect(customerOrderService.verifyCustomerPayment).toHaveBeenCalledWith("online-order-1", expect.objectContaining({ razorpay_payment_id: "payment-1" })));
    expect(await screen.findByText("Payment verified by Farm2Home.")).toBeTruthy();
  });

  it("uses the existing cancellation API to cancel an unpaid online order", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    customerOrderService.checkoutCustomerCart.mockResolvedValue([onlineOrder]);
    renderApp("/checkout");
    fireEvent.click(await screen.findByLabelText(/Razorpay test checkout/));
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel unpaid order" }));
    await waitFor(() => expect(customerOrderService.cancelCustomerOrder).toHaveBeenCalledWith("online-order-1"));
    expect(await screen.findByText("Order cancelled. Reserved stock was returned.")).toBeTruthy();
  });

  it("shows customer orders and refreshes the order list", async () => {
    renderApp("/orders");
    expect(await screen.findByRole("heading", { name: "My Orders" })).toBeTruthy();
    expect(await screen.findByText("Order order-1")).toBeTruthy();
    const countBeforeRefresh = customerOrderService.listCustomerOrders.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Refresh orders" }));
    await waitFor(() => expect(customerOrderService.listCustomerOrders).toHaveBeenCalledTimes(countBeforeRefresh + 1));
  });

  it("loads customer order details and refreshes an updated status", async () => {
    let latestStatus = "Confirmed";
    customerOrderService.getCustomerOrder.mockImplementation(async () => ({ ...order, status: latestStatus }));
    renderApp("/orders/order-1");
    expect(await screen.findByRole("heading", { name: "Order details" })).toBeTruthy();
    expect(await screen.findByText("Green Farm · Pune, Maharashtra")).toBeTruthy();
    latestStatus = "Accepted";
    fireEvent.click(screen.getByRole("button", { name: "Refresh status" }));
    expect(await screen.findByText("Accepted")).toBeTruthy();
    expect(customerOrderService.getOrderTraceability).toHaveBeenCalledWith("order-1");
  });

  it("does not let a farmer open customer order pages", async () => {
    renderApp("/orders", farmerUser);
    expect((await screen.findByRole("alert")).textContent).toContain("Your account is not permitted");
    expect(customerOrderService.listCustomerOrders).not.toHaveBeenCalled();
  });
});
