import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

const links = [
  ["/farmer", "Overview", true],
  ["/farmer/farm", "My Farm"],
  ["/farmer/products", "My Products"],
  ["/farmer/batches", "Milk Batches"],
  ["/farmer/orders", "Incoming Orders"],
  ["/farmer/sales", "Sales"],
];

export default function FarmerLayout() {
  const { user } = useAuth();
  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-8 rounded-3xl bg-emerald-950 p-6 text-white sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-200">Farmer workspace</p>
        <h1 className="mt-2 text-3xl font-bold">Welcome, {user.name}</h1>
        <p className="mt-2 text-emerald-100">Manage your farm, dairy listings, milk batches and customer orders.</p>
      </div>
      <nav aria-label="Farmer dashboard" className="mb-8 flex gap-2 overflow-x-auto border-b border-stone-200 pb-3">
        {links.map(([to, label, end]) => <NavLink key={to} to={to} end={end} className={({ isActive }) => `whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold ${isActive ? "bg-emerald-800 text-white" : "text-stone-600 hover:bg-emerald-50 hover:text-emerald-900"}`}>{label}</NavLink>)}
      </nav>
      <Outlet />
    </div>
  );
}
