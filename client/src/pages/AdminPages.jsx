import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getApiErrorMessage } from "../services/api.js";
import {
  createAdminDeliveryPartner,
  listAdminFarms,
  listAdminProducts,
  listAdminQualityReports,
  reviewAdminFarm,
  reviewAdminQualityReport,
  setAdminProductAvailability,
} from "../services/adminService.js";

function Status({ value }) {
  const positive = ["approved", "verified", "active"].includes(value);
  const negative = ["rejected", "suspended"].includes(value);
  const colors = positive ? "bg-emerald-100 text-emerald-900" : negative ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900";
  return <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${colors}`}>{value || "Unknown"}</span>;
}

function PageState({ loading, error, empty, children }) {
  if (loading) return <p className="py-10 text-center text-stone-600" role="status">Loading admin data…</p>;
  if (error) return <p className="form-error" role="alert">{error}</p>;
  if (empty) return <div className="rounded-2xl bg-white p-8 text-center text-stone-600 ring-1 ring-stone-200">{empty}</div>;
  return children;
}

function SummaryCard({ label, value, detail }) {
  return <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200"><p className="text-sm font-medium text-stone-500">{label}</p><p className="mt-2 text-3xl font-bold text-stone-900">{value}</p>{detail && <p className="mt-1 text-sm text-stone-500">{detail}</p>}</article>;
}

export function AdminOverviewPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [farms, products, reports] = await Promise.all([
        listAdminFarms(), listAdminProducts(), listAdminQualityReports(),
      ]);
      setData({ farms, products, reports });
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (loading || error) return <PageState loading={loading} error={error} />;
  const pending = data.farms.filter((farm) => farm.verificationStatus === "pending").length;
  const approved = data.farms.filter((farm) => farm.verificationStatus === "approved").length;
  const rejected = data.farms.filter((farm) => farm.verificationStatus === "rejected").length;
  const farmersWithFarms = new Set(data.farms.map((farm) => farm.farmer?._id).filter(Boolean)).size;
  const submittedReports = data.reports.filter((report) => report.status === "submitted").length;
  return (
    <div className="space-y-7">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Farmers with farm profiles" value={farmersWithFarms} detail={`${data.farms.length} farm records returned by the admin API`} />
        <SummaryCard label="Pending farm verifications" value={pending} />
        <SummaryCard label="Approved farms" value={approved} />
        <SummaryCard label="Rejected farms" value={rejected} />
      </section>
      <section className="grid gap-5 lg:grid-cols-2">
        <article className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200">
          <h2 className="text-lg font-semibold">Review queue</h2>
          <p className="mt-2 text-sm text-stone-600">{pending} farm profiles and {submittedReports} quality reports are awaiting review.</p>
          <div className="mt-4 flex flex-wrap gap-3"><Link className="button-primary" to="/admin/farms">Review farms</Link><Link className="button-secondary" to="/admin/quality-reports">Review quality reports</Link></div>
        </article>
        <article className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200">
          <h2 className="text-lg font-semibold">Other workflows</h2>
          <p className="mt-2 text-sm text-stone-600">{data.products.length} products have listing controls. Assign pickup ready orders to active delivery partners and review delivery progress.</p>
          <div className="mt-4 flex flex-wrap gap-3"><Link className="button-secondary" to="/admin/products">Manage listings</Link><Link className="button-secondary" to="/admin/delivery-assignments">Assign deliveries</Link><Link className="button-secondary" to="/admin/delivery-partners">Create delivery partner</Link></div>
        </article>
      </section>
    </div>
  );
}

function FarmCard({ farm, busy, onReview }) {
  const [reviewNote, setReviewNote] = useState("");
  const [error, setError] = useState("");
  async function submit(decision) {
    if (decision === "rejected" && !reviewNote.trim()) {
      setError("A reason is required when rejecting a farm.");
      return;
    }
    setError("");
    try {
      await onReview(farm, decision, reviewNote.trim());
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    }
  }
  const coords = farm.location?.coordinates;
  return (
    <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h3 className="text-lg font-semibold">{farm.name}</h3><p className="mt-1 text-sm text-stone-600">{farm.farmer?.name || "Farmer record unavailable"} · {farm.farmer?.email || "No email"}</p></div>
        <Status value={farm.verificationStatus} />
      </div>
      <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
        <div><dt className="text-stone-500">Farm description</dt><dd className="mt-1">{farm.description || "Not provided"}</dd></div>
        <div><dt className="text-stone-500">Farmer phone</dt><dd className="mt-1">{farm.farmer?.phone || "Not provided"}</dd></div>
        <div><dt className="text-stone-500">Address</dt><dd className="mt-1">{farm.address?.line1}, {farm.address?.city}, {farm.address?.state} {farm.address?.postalCode}</dd></div>
        <div><dt className="text-stone-500">Herd</dt><dd className="mt-1">{farm.cowCount ?? 0} cows · {farm.buffaloCount ?? 0} buffaloes</dd></div>
        <div><dt className="text-stone-500">Farm coordinates</dt><dd className="mt-1">{coords ? `${coords[1]}, ${coords[0]} (latitude, longitude)` : "Not provided"}</dd></div>
        <div><dt className="text-stone-500">Previous review</dt><dd className="mt-1">{farm.reviewNote || "No review note"}{farm.reviewedAt ? ` · ${new Date(farm.reviewedAt).toLocaleString()}` : ""}</dd></div>
      </dl>
      {farm.verificationStatus === "pending" && <div className="mt-5 border-t border-stone-100 pt-4">
        <label className="form-label">Review note <span className="font-normal text-stone-500">(required to reject)</span><textarea className="form-input mt-1" rows={2} maxLength={1000} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} /></label>
        {error && <p className="mt-3 form-error" role="alert">{error}</p>}
        <div className="mt-3 flex flex-wrap gap-2"><button className="button-primary" disabled={busy} onClick={() => void submit("approved")}>{busy ? "Saving…" : "Approve farm"}</button><button className="button-secondary text-red-700" disabled={busy} onClick={() => void submit("rejected")}>Reject farm</button></div>
      </div>}
    </article>
  );
}

export function AdminFarmsPage() {
  const [farms, setFarms] = useState([]);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setFarms(await listAdminFarms()); }
    catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const visible = useMemo(() => farms.filter((farm) => {
    const statusMatches = filter === "all" || farm.verificationStatus === filter;
    const query = search.trim().toLowerCase();
    const searchMatches = !query || `${farm.name} ${farm.farmer?.name ?? ""} ${farm.farmer?.email ?? ""}`.toLowerCase().includes(query);
    return statusMatches && searchMatches;
  }), [farms, filter, search]);
  async function review(farm, decision, reviewNote) {
    setBusyId(farm.farmer?._id ?? farm.farmer);
    setNotice("");
    try {
      await reviewAdminFarm(farm.farmer?._id ?? farm.farmer, decision, reviewNote || undefined);
      setNotice(`${farm.name} was ${decision}.`);
      await load();
    } finally {
      setBusyId("");
    }
  }
  return <section className="space-y-5">
    <div><h2 className="text-2xl font-bold">Farm verification</h2><p className="mt-1 text-stone-600">Review submitted farm details. Approval makes the farm eligible for marketplace listings.</p></div>
    {notice && <p className="form-success" role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="grid gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 sm:grid-cols-[1fr_220px]">
      <label className="form-label">Search farmer or farm<input className="form-input mt-1" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or email" /></label>
      <label className="form-label">Verification status<select className="form-input mt-1" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All farms</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label>
    </div>
    <PageState loading={loading} empty={error ? undefined : visible.length ? undefined : farms.length ? "No farms match these filters." : "There are no farm profiles to review."}>
      <div className="space-y-4">{visible.map((farm) => <FarmCard key={farm._id} farm={farm} busy={busyId === (farm.farmer?._id ?? farm.farmer)} onReview={review} />)}</div>
    </PageState>
  </section>;
}

export function AdminProductsPage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setProducts(await listAdminProducts()); }
    catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function toggle(product) {
    setBusyId(product._id);
    setError("");
    setNotice("");
    try {
      await setAdminProductAvailability(product._id, !product.isAvailable);
      setNotice(`${product.name} listing marked ${product.isAvailable ? "unavailable" : "available"}.`);
      await load();
    } catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setBusyId(""); }
  }
  return <section className="space-y-5"><div><h2 className="text-2xl font-bold">Product listings</h2><p className="mt-1 text-stone-600">Listing availability is separate from farm verification and batch quality review.</p></div>{notice && <p className="form-success" role="status">{notice}</p>}{error && <p className="form-error" role="alert">{error}</p>}<PageState loading={loading} empty={error ? undefined : "No products have been listed."}><div className="grid gap-4 lg:grid-cols-2">{products.map((product) => <article key={product._id} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-semibold">{product.name}</h3><p className="mt-1 text-sm text-stone-600">{product.milkType} milk · {product.farmer?.name || "Farmer unavailable"} · {product.farm?.name || "Farm unavailable"}</p></div><Status value={product.isAvailable ? "available listing" : "unavailable listing"} /></div><dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-stone-500">Farm verification</dt><dd className="mt-1"><Status value={product.farm?.verificationStatus} /></dd></div><div><dt className="text-stone-500">Available batch stock</dt><dd className="mt-1 font-semibold">{product.availableQuantityLitres} L</dd></div><div><dt className="text-stone-500">Price</dt><dd className="mt-1">₹{(product.pricePaise / 100).toFixed(2)} / L</dd></div></dl><button className="button-secondary mt-4" disabled={busyId === product._id} onClick={() => void toggle(product)}>{busyId === product._id ? "Updating…" : product.isAvailable ? "Make listing unavailable" : "Make listing available"}</button></article>)}</div></PageState></section>;
}

export function AdminQualityReportsPage() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [notes, setNotes] = useState({});
  const load = useCallback(async () => {
    setError("");
    try { setReports(await listAdminQualityReports()); }
    catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function review(report, decision) {
    if (decision === "rejected" && !notes[report._id]?.trim()) {
      setError("A reason is required when rejecting a quality report.");
      return;
    }
    setBusyId(report._id);
    setError("");
    setNotice("");
    try {
      await reviewAdminQualityReport(report._id, decision, notes[report._id]?.trim());
      setNotice(`Quality report was ${decision}.`);
      await load();
    } catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setBusyId(""); }
  }
  return <section className="space-y-5"><div><h2 className="text-2xl font-bold">Milk quality reports</h2><p className="mt-1 text-stone-600">Review only the values submitted for each batch. Verification records a review decision; it does not create or alter test results.</p></div>{notice && <p className="form-success" role="status">{notice}</p>}{error && <p className="form-error" role="alert">{error}</p>}<PageState loading={loading} empty={error ? undefined : "No quality reports have been submitted."}><div className="space-y-4">{reports.map((report) => <article key={report._id} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">Batch {report.batch?.batchId || "unavailable"} · {report.batch?.milkType || "milk type unavailable"} milk</h3><p className="mt-1 text-sm text-stone-600">{report.farmer?.name || "Farmer unavailable"} · tested {new Date(report.testedAt).toLocaleString()}</p></div><Status value={report.status} /></div><p className="mt-3 text-sm text-stone-600">Source: {report.source || "Not provided"}</p><ul className="mt-3 grid gap-2 sm:grid-cols-2">{report.testDetails?.map((detail, index) => <li key={`${detail.name}-${index}`} className="rounded-lg bg-stone-50 p-3 text-sm"><span className="font-medium">{detail.name}:</span> {detail.value}{detail.unit ? ` ${detail.unit}` : ""}</li>)}</ul>{report.reviewNote && <p className="mt-3 text-sm text-stone-600">Review note: {report.reviewNote}</p>}{report.status === "submitted" && <div className="mt-4 border-t border-stone-100 pt-4"><label className="form-label">Review note <span className="font-normal text-stone-500">(required to reject)</span><textarea className="form-input mt-1" rows={2} maxLength={1000} value={notes[report._id] ?? ""} onChange={(event) => setNotes({ ...notes, [report._id]: event.target.value })} /></label><div className="mt-3 flex gap-2"><button className="button-primary" disabled={busyId === report._id} onClick={() => void review(report, "verified")}>{busyId === report._id ? "Saving…" : "Verify report"}</button><button className="button-secondary text-red-700" disabled={busyId === report._id} onClick={() => void review(report, "rejected")}>Reject report</button></div></div>}</article>)}</div></PageState></section>;
}

export function AdminDeliveryPartnersPage() {
  const [fields, setFields] = useState({ name: "", email: "", password: "" });
  const [created, setCreated] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setCreated(null);
    try {
      const partner = await createAdminDeliveryPartner({ name: fields.name.trim(), email: fields.email.trim(), password: fields.password });
      setCreated(partner);
      setFields({ name: "", email: "", password: "" });
    } catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setSaving(false); }
  }
  return <section className="mx-auto max-w-3xl space-y-5"><div><h2 className="text-2xl font-bold">Create delivery partner</h2><p className="mt-1 text-stone-600">The current admin API supports creating a partner account. It does not provide a partner list or editing endpoint.</p></div>{created && <p className="form-success" role="status">Created delivery partner {created.name} ({created.email}).</p>}{error && <p className="form-error" role="alert">{error}</p>}<form className="grid gap-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200" onSubmit={submit}><label className="form-label">Name<input className="form-input mt-1" required maxLength={120} value={fields.name} onChange={(event) => setFields({ ...fields, name: event.target.value })} /></label><label className="form-label">Email<input className="form-input mt-1" required type="email" maxLength={254} value={fields.email} onChange={(event) => setFields({ ...fields, email: event.target.value })} /></label><label className="form-label">Temporary password<input className="form-input mt-1" required type="password" minLength={12} maxLength={128} value={fields.password} onChange={(event) => setFields({ ...fields, password: event.target.value })} /><span className="mt-1 block text-xs font-normal text-stone-500">At least 12 characters. The backend stores only a password hash.</span></label><button className="button-primary justify-self-start" disabled={saving}>{saving ? "Creating…" : "Create delivery partner"}</button></form></section>;
}
