import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { getApiErrorMessage } from "../services/api.js";
import { addCartItem, getProduct, listProducts } from "../services/marketplaceService.js";

function money(pricePaise) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(pricePaise / 100);
}

function ProductCard({ product, onAdd, busyId }) {
  return (
    <article className="flex flex-col rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
      <div className="flex items-start justify-between gap-3">
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold capitalize text-emerald-900">{product.milkType} milk</span>
        <span className="text-sm text-stone-500">{product.availableQuantityLitres} L available</span>
      </div>
      <h3 className="mt-4 text-xl font-semibold">{product.name}</h3>
      <p className="mt-1 text-sm text-stone-600">{product.farmer?.name} · {product.farm?.name}</p>
      <p className="mt-1 text-sm text-stone-500">{product.farm?.address?.city}, {product.farm?.address?.state}</p>
      {product.description && <p className="mt-3 line-clamp-2 text-sm text-stone-600">{product.description}</p>}
      <p className="mt-4 text-lg font-bold text-emerald-900">{money(product.pricePaise)} <span className="text-sm font-normal text-stone-500">/ litre</span></p>
      <div className="mt-5 flex gap-2">
        <Link className="button-secondary flex-1" to={`/products/${product._id}`}>Details</Link>
        <button className="button-primary flex-1" disabled={busyId === product._id} onClick={() => onAdd(product)}>
          {busyId === product._id ? "Adding…" : "Add 1 L"}
        </button>
      </div>
    </article>
  );
}

export function MarketplacePage() {
  const { isAuthenticated, user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState({ q: searchParams.get("q") ?? "", milkType: searchParams.get("milkType") ?? "", city: searchParams.get("city") ?? "", sort: searchParams.get("sort") ?? "newest" });
  const [result, setResult] = useState({ products: [], pagination: { page: 1, pages: 0, total: 0 } });
  const [page, setPage] = useState(Number(searchParams.get("page")) || 1);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    let active = true;
    setStatus("loading"); setError("");
    listProducts({ ...filters, milkType: filters.milkType || undefined, city: filters.city.trim() || undefined, q: filters.q.trim() || undefined, page, limit: 12 })
      .then((data) => { if (active) { setResult(data); setStatus("ready"); } })
      .catch((requestError) => { if (active) { setError(getApiErrorMessage(requestError)); setStatus("error"); } });
    return () => { active = false; };
  }, [filters, page]);

  function submitFilters(event) {
    event.preventDefault(); setPage(1);
    const next = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => { if (value) next.set(key, value); });
    setSearchParams(next);
  }

  async function add(product) {
    if (!isAuthenticated || user?.role !== "customer") {
      setNotice("Sign in with a customer account to add items to your cart."); return;
    }
    setBusyId(product._id); setNotice("");
    try { await addCartItem(product._id, 1); setNotice(`${product.name} was added to your cart.`); }
    catch (requestError) { setNotice(getApiErrorMessage(requestError)); }
    finally { setBusyId(""); }
  }

  return (
    <section className="mx-auto max-w-6xl">
      <div className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-800">Local dairy marketplace</p>
        <h1 className="mt-2 text-3xl font-bold">Fresh from verified farms</h1>
        <p className="mt-2 text-stone-600">Browse currently available milk from approved local farms.</p>
      </div>
      <form className="mb-6 grid gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 sm:grid-cols-2 lg:grid-cols-5" onSubmit={submitFilters}>
        <label className="form-label lg:col-span-2">Search products or farmers<input className="form-input" value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder="Milk, farm or farmer" /></label>
        <label className="form-label">Milk type<select className="form-input" value={filters.milkType} onChange={(event) => setFilters({ ...filters, milkType: event.target.value })}><option value="">All types</option><option value="cow">Cow milk</option><option value="buffalo">Buffalo milk</option></select></label>
        <label className="form-label">City<input className="form-input" value={filters.city} onChange={(event) => setFilters({ ...filters, city: event.target.value })} placeholder="Any city" /></label>
        <label className="form-label">Sort by<select className="form-input" value={filters.sort} onChange={(event) => setFilters({ ...filters, sort: event.target.value })}><option value="newest">Recently added</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option></select></label>
        <button className="button-primary sm:col-span-2 lg:col-span-5" type="submit">Apply filters</button>
      </form>
      {notice && <p className="mb-5 form-success" role="status">{notice}{notice.startsWith("Sign in") && <> <Link className="font-semibold underline" to="/login">Sign in</Link></>}</p>}
      {status === "loading" && <p role="status" className="py-12 text-center text-stone-600">Loading available products…</p>}
      {status === "error" && <p role="alert" className="form-error">{error}</p>}
      {status === "ready" && result.products.length === 0 && <div className="rounded-2xl bg-white p-10 text-center text-stone-600 ring-1 ring-stone-200">No available products match these filters.</div>}
      {status === "ready" && result.products.length > 0 && <>
        <p className="mb-4 text-sm text-stone-600">{result.pagination.total} available product{result.pagination.total === 1 ? "" : "s"}</p>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{result.products.map((product) => <ProductCard key={product._id} product={product} onAdd={add} busyId={busyId} />)}</div>
        {result.pagination.pages > 1 && <div className="mt-8 flex items-center justify-center gap-4"><button className="button-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span className="text-sm">Page {result.pagination.page} of {result.pagination.pages}</span><button className="button-secondary" disabled={page >= result.pagination.pages} onClick={() => setPage(page + 1)}>Next</button></div>}
      </>}
    </section>
  );
}

export function ProductDetailsPage() {
  const { productId } = useParams();
  const { isAuthenticated, user } = useAuth();
  const [product, setProduct] = useState(null); const [status, setStatus] = useState("loading");
  const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [quantity, setQuantity] = useState(1);
  useEffect(() => {
    let active = true; setStatus("loading");
    getProduct(productId).then((data) => { if (active) { setProduct(data); setStatus("ready"); } }).catch((requestError) => { if (active) { setError(getApiErrorMessage(requestError)); setStatus("error"); } });
    return () => { active = false; };
  }, [productId]);
  async function add() {
    if (!isAuthenticated || user?.role !== "customer") { setNotice("Sign in with a customer account to add items to your cart."); return; }
    try { await addCartItem(product._id, Number(quantity)); setNotice("This product was added to your cart."); }
    catch (requestError) { setNotice(getApiErrorMessage(requestError)); }
  }
  if (status === "loading") return <p role="status" className="mx-auto max-w-4xl">Loading product…</p>;
  if (status === "error") return <div className="mx-auto max-w-4xl"><p role="alert" className="form-error">{error}</p><Link className="mt-4 inline-block text-emerald-900 underline" to="/marketplace">Back to marketplace</Link></div>;
  return <section className="mx-auto max-w-4xl rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200 sm:p-9">
    <Link className="text-sm font-medium text-emerald-900 underline" to="/marketplace">← Back to marketplace</Link>
    <div className="mt-6 flex flex-wrap items-center gap-3"><span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold capitalize text-emerald-900">{product.milkType} milk</span><span className="text-sm text-stone-600">{product.availableQuantityLitres} L currently available</span></div>
    <h1 className="mt-4 text-3xl font-bold">{product.name}</h1>
    <p className="mt-2 text-stone-600">From {product.farmer?.name} at {product.farm?.name}</p>
    <p className="mt-1 text-stone-500">{product.farm?.address?.line1}, {product.farm?.address?.city}, {product.farm?.address?.state} {product.farm?.address?.postalCode}</p>
    <p className="mt-6 text-2xl font-bold text-emerald-900">{money(product.pricePaise)} <span className="text-base font-normal text-stone-500">per litre</span></p>
    {product.description && <p className="mt-5 whitespace-pre-line leading-7 text-stone-700">{product.description}</p>}
    <div className="mt-8 flex max-w-sm items-end gap-3"><label className="form-label flex-1">Quantity (litres)<input className="form-input" type="number" min="0.1" max={product.availableQuantityLitres} step="0.1" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label><button className="button-primary" disabled={!quantity || Number(quantity) <= 0 || Number(quantity) > product.availableQuantityLitres} onClick={add}>Add to cart</button></div>
    {notice && <p className="mt-4 form-success" role="status">{notice}{notice.startsWith("Sign in") && <> <Link className="font-semibold underline" to="/login">Sign in</Link></>}</p>}
    <p className="mt-6 rounded-lg bg-stone-50 p-4 text-sm text-stone-600">Batch and quality traceability is shown for eligible orders through the secure order traceability view.</p>
  </section>;
}
