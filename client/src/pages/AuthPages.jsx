import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { getApiErrorMessage } from "../services/api.js";

function AuthCard({ title, children }) {
  return (
    <section className="mx-auto w-full max-w-md rounded-2xl bg-white p-8 shadow-sm ring-1 ring-stone-200">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-800">
        Farm2Home
      </p>
      <h1 className="mt-3 text-3xl font-bold text-stone-900">{title}</h1>
      {children}
    </section>
  );
}

export function LoginPage() {
  const { isAuthenticated, status, signIn } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === "loading") {
    return <p role="status" className="p-8 text-center">Checking your session…</p>;
  }
  if (isAuthenticated) return <Navigate to="/account" replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await signIn(form);
      navigate(location.state?.from?.pathname ?? "/account", { replace: true });
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard title="Sign in">
      <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
        {error && <p className="form-error" role="alert">{error}</p>}
        <label className="form-label">
          Email
          <input
            autoComplete="email"
            className="form-input"
            type="email"
            required
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
          />
        </label>
        <label className="form-label">
          Password
          <input
            autoComplete="current-password"
            className="form-input"
            type="password"
            required
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
          />
        </label>
        <button className="button-primary w-full" disabled={submitting}>
          {submitting ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="mt-5 text-sm text-stone-600">
        New to Farm2Home? <Link className="text-emerald-800 underline" to="/register">Create an account</Link>
      </p>
    </AuthCard>
  );
}

export function RegisterPage() {
  const { isAuthenticated, status, signUp } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "customer",
  });
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === "loading") {
    return <p role="status" className="p-8 text-center">Checking your session…</p>;
  }
  if (isAuthenticated) return <Navigate to="/account" replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await signUp(form);
      navigate("/account", { replace: true });
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard title="Create an account">
      <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
        {error && <p className="form-error" role="alert">{error}</p>}
        <label className="form-label">
          Full name
          <input
            autoComplete="name"
            className="form-input"
            required
            maxLength={120}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
        </label>
        <label className="form-label">
          Email
          <input
            autoComplete="email"
            className="form-input"
            type="email"
            required
            maxLength={254}
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
          />
        </label>
        <label className="form-label">
          Password
          <input
            autoComplete="new-password"
            className="form-input"
            type="password"
            required
            minLength={12}
            maxLength={128}
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
          />
          <span className="mt-1 block text-xs font-normal text-stone-500">
            Use at least 12 characters.
          </span>
        </label>
        <label className="form-label">
          Account type
          <select
            className="form-input"
            value={form.role}
            onChange={(event) => setForm({ ...form, role: event.target.value })}
          >
            <option value="customer">Customer</option>
            <option value="farmer">Farmer</option>
          </select>
        </label>
        <button className="button-primary w-full" disabled={submitting}>
          {submitting ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="mt-5 text-sm text-stone-600">
        Already registered? <Link className="text-emerald-800 underline" to="/login">Sign in</Link>
      </p>
    </AuthCard>
  );
}
