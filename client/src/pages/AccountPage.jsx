import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { getApiErrorMessage } from "../services/api.js";

const roleLabels = {
  customer: "Customer",
  farmer: "Farmer",
  admin: "Administrator",
  delivery: "Delivery partner",
};

export default function AccountPage() {
  const { user, saveProfile } = useAuth();
  const [form, setForm] = useState({ name: user.name, phone: user.phone ?? "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({ name: user.name, phone: user.phone ?? "" });
  }, [user.name, user.phone]);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError(null);
    const fields = { name: form.name.trim(), phone: form.phone.trim() };

    try {
      await saveProfile(fields);
      setMessage("Your profile has been updated.");
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl">
      <div className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-800">
          {roleLabels[user.role] ?? "Farm2Home account"}
        </p>
        <h1 className="mt-2 text-3xl font-bold text-stone-900">Your account</h1>
        <p className="mt-2 text-stone-600">Manage the profile attached to your signed-in account.</p>
      </div>

      <div className="grid gap-6 md:grid-cols-[1fr_1.2fr]">
        <aside className="rounded-2xl bg-emerald-950 p-6 text-white">
          <h2 className="text-lg font-semibold">Account details</h2>
          <dl className="mt-5 space-y-4 text-sm">
            <div>
              <dt className="text-emerald-200">Email</dt>
              <dd className="mt-1 break-words font-medium">{user.email}</dd>
            </div>
            <div>
              <dt className="text-emerald-200">Account type</dt>
              <dd className="mt-1 font-medium">{roleLabels[user.role] ?? user.role}</dd>
            </div>
            <div>
              <dt className="text-emerald-200">Account status</dt>
              <dd className="mt-1 font-medium">{user.status}</dd>
            </div>
          </dl>
        </aside>

        <form className="space-y-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200" onSubmit={handleSubmit}>
          <h2 className="text-lg font-semibold text-stone-900">Profile</h2>
          {message && <p className="form-success" role="status">{message}</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <label className="form-label">
            Full name
            <input
              className="form-input"
              required
              maxLength={120}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </label>
          <label className="form-label">
            Phone
            <input
              className="form-input"
              type="tel"
              minLength={7}
              maxLength={24}
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </label>
          <button className="button-primary" disabled={saving}>
            {saving ? "Saving…" : "Save profile"}
          </button>
        </form>
      </div>
    </section>
  );
}
