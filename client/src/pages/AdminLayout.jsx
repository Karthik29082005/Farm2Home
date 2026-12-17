import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

const links = [
  ["/admin", "Overview", true],
  ["/admin/farms", "Farm verification"],
  ["/admin/products", "Products"],
  ["/admin/quality-reports", "Quality reports"],
  ["/admin/delivery-partners", "Delivery partners"],
  ["/admin/delivery-assignments", "Delivery assignment"],
];

export default function AdminLayout() {
  const { user } = useAuth();
  return (
    <div className="mx-auto max-w-7xl">
      <header className="mb-8 rounded-3xl bg-stone-900 p-6 text-white sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-300">Farm2Home administration</p>
        <h1 className="mt-2 text-3xl font-bold">Welcome, {user.name}</h1>
        <p className="mt-2 text-stone-300">Review farm submissions, product listings and submitted quality reports.</p>
      </header>
      <nav aria-label="Admin dashboard" className="mb-8 flex gap-2 overflow-x-auto border-b border-stone-200 pb-3">
        {links.map(([to, label, end]) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold ${isActive ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"}`}
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
