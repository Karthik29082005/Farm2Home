import { useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import AccountPage from "./pages/AccountPage.jsx";
import AdminLayout from "./pages/AdminLayout.jsx";
import {
  AdminDeliveryPartnersPage,
  AdminFarmsPage,
  AdminOverviewPage,
  AdminProductsPage,
  AdminQualityReportsPage,
} from "./pages/AdminPages.jsx";
import { LoginPage, RegisterPage } from "./pages/AuthPages.jsx";
import CartPage from "./pages/CartPage.jsx";
import CheckoutPage from "./pages/CheckoutPage.jsx";
import { CustomerOrderDetailsPage, CustomerOrderHistoryPage } from "./pages/CustomerOrdersPage.jsx";
import FarmerLayout from "./pages/FarmerLayout.jsx";
import {
  FarmerBatchesPage,
  FarmerFarmPage,
  FarmerOrdersPage,
  FarmerOverviewPage,
  FarmerProductsPage,
  FarmerSalesPage,
} from "./pages/FarmerPages.jsx";
import { MarketplacePage, ProductDetailsPage } from "./pages/MarketplacePage.jsx";
import { AdminDeliveryAssignmentsPage, DeliveryDashboardPage } from "./pages/DeliveryPages.jsx";
import ProtectedRoute from "./routes/ProtectedRoute.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import { getApiErrorMessage } from "./services/api.js";

const accountLabels = {
  customer: "My Account",
  farmer: "Farmer account",
  admin: "Admin account",
  delivery: "Delivery account",
};

export default function App() {
  const { isAuthenticated, signOut, user } = useAuth();
  const [logoutError, setLogoutError] = useState(null);
  const navigate = useNavigate();

  async function handleSignOut() {
    setLogoutError(null);
    try {
      await signOut();
      navigate("/", { replace: true });
    } catch (error) {
      setLogoutError(getApiErrorMessage(error));
    }
  }

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Link className="text-lg font-bold tracking-tight text-emerald-900" to="/">
            Farm2Home
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <Link className="font-medium text-stone-700 hover:text-emerald-900" to="/marketplace">Marketplace</Link>
            {isAuthenticated ? (
              <>
                <span className="hidden text-stone-600 sm:inline">
                  {user.name} · {user.role}
                </span>
                <Link className="font-medium text-emerald-900 hover:underline" to="/account">
                  {accountLabels[user.role] ?? "Account"}
                </Link>
                {user.role === "farmer" && <Link className="font-medium text-emerald-900 hover:underline" to="/farmer">Dashboard</Link>}
                {user.role === "admin" && <Link className="font-medium text-emerald-900 hover:underline" to="/admin">Admin dashboard</Link>}
                {user.role === "delivery" && <Link className="font-medium text-emerald-900 hover:underline" to="/delivery">Delivery dashboard</Link>}
                {user.role === "delivery" && <Link className="font-medium text-emerald-900 hover:underline" to="/delivery">Delivery dashboard</Link>}
                {user.role === "delivery" && <Link className="font-medium text-emerald-900 hover:underline" to="/delivery">Delivery dashboard</Link>}
                {user.role === "customer" && <><Link className="font-medium text-emerald-900 hover:underline" to="/cart">Cart</Link><Link className="font-medium text-emerald-900 hover:underline" to="/orders">My Orders</Link></>}
                <button className="font-medium text-stone-700 hover:text-emerald-900" onClick={handleSignOut}>
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link className="font-medium text-stone-700 hover:text-emerald-900" to="/login">
                  Sign in
                </Link>
                <Link className="button-primary" to="/register">
                  Create account
                </Link>
              </>
            )}
          </div>
        </nav>
      </header>

      <main className="px-5 py-12 sm:py-16">
        {logoutError && (
          <p className="mx-auto mb-6 max-w-3xl form-error" role="alert">
            {logoutError}
          </p>
        )}
        <Routes>
          <Route
            path="/"
            element={
              <section className="mx-auto max-w-5xl py-10 sm:py-20">
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-800">
                  Farm-to-home dairy
                </p>
                <h1 className="mt-4 max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
                  Fresh dairy, directly from local farms.
                </h1>
                <p className="mt-5 max-w-2xl text-lg leading-8 text-stone-600">
                  Discover local farmers and traceable dairy products, with a direct connection
                  from farm to home.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Link className="button-primary" to="/marketplace">Browse marketplace</Link>
                  {isAuthenticated ? (
                    <Link className="button-primary" to="/account">Go to your account</Link>
                  ) : (
                    <>
                      <Link className="button-primary" to="/register">Get started</Link>
                      <Link className="button-secondary" to="/login">Sign in</Link>
                    </>
                  )}
                </div>
              </section>
            }
          />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/marketplace" element={<MarketplacePage />} />
          <Route path="/products/:productId" element={<ProductDetailsPage />} />
          <Route element={<ProtectedRoute allowedRoles={["customer"]} />}>
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/orders" element={<CustomerOrderHistoryPage />} />
            <Route path="/orders/:orderId" element={<CustomerOrderDetailsPage />} />
          </Route>
          <Route element={<ProtectedRoute allowedRoles={["farmer"]} />}>
            <Route path="/farmer" element={<FarmerLayout />}>
              <Route index element={<FarmerOverviewPage />} />
              <Route path="farm" element={<FarmerFarmPage />} />
              <Route path="products" element={<FarmerProductsPage />} />
              <Route path="batches" element={<FarmerBatchesPage />} />
              <Route path="orders" element={<FarmerOrdersPage />} />
              <Route path="sales" element={<FarmerSalesPage />} />
            </Route>
          </Route>
          <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminOverviewPage />} />
              <Route path="farms" element={<AdminFarmsPage />} />
              <Route path="products" element={<AdminProductsPage />} />
              <Route path="quality-reports" element={<AdminQualityReportsPage />} />
              <Route path="delivery-partners" element={<AdminDeliveryPartnersPage />} />
              <Route path="delivery-assignments" element={<AdminDeliveryAssignmentsPage />} />
            </Route>
          </Route>
          <Route element={<ProtectedRoute allowedRoles={["delivery"]} />}>
            <Route path="/delivery" element={<DeliveryDashboardPage />} />
          </Route>
          <Route element={<ProtectedRoute allowedRoles={["customer", "farmer", "admin", "delivery"]} />}>
            <Route path="/account" element={<AccountPage />} />
          </Route>
          <Route path="/forbidden" element={<p className="mx-auto max-w-xl text-center" role="alert">Your account is not permitted to open that page.</p>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
