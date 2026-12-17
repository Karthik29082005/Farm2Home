import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getApiErrorMessage } from "../services/api.js";
import { getCart, removeCartItem, updateCartItem } from "../services/marketplaceService.js";

function money(paise) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
}

export default function CartPage() {
  const [cart, setCart] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const refresh = useCallback(async () => setCart(await getCart()), []);

  useEffect(() => {
    let active = true;
    getCart()
      .then((data) => { if (active) { setCart(data); setStatus("ready"); } })
      .catch((requestError) => { if (active) { setError(getApiErrorMessage(requestError)); setStatus("error"); } });
    return () => { active = false; };
  }, []);

  const subtotalPaise = useMemo(
    () => cart?.items?.reduce((sum, item) => sum + Math.round((item.product?.pricePaise ?? 0) * item.quantityLitres), 0) ?? 0,
    [cart],
  );
  const stockIssue = cart?.items?.some(({ product, quantityLitres }) => {
    const limit = product ? Math.min(product.availableQuantityLitres, product.dailyQuantityLitres) : 0;
    return !product || !product.isAvailable || quantityLitres > limit;
  }) ?? false;

  async function change(productId, quantity) {
    setBusyId(productId);
    setError("");
    try {
      if (quantity <= 0) await removeCartItem(productId);
      else await updateCartItem(productId, quantity);
      await refresh();
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
      try { await refresh(); } catch { /* Keep the mutation error visible. */ }
    } finally {
      setBusyId("");
    }
  }

  if (status === "loading") return <p role="status" className="mx-auto max-w-4xl">Loading your cart…</p>;
  if (status === "error") return <section className="mx-auto max-w-4xl"><h1 className="mb-4 text-3xl font-bold">Your cart</h1><p role="alert" className="form-error">{error}</p></section>;

  return (
    <section className="mx-auto max-w-4xl">
      <div className="mb-7 flex items-end justify-between gap-4">
        <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-800">Shopping</p><h1 className="mt-2 text-3xl font-bold">Your cart</h1></div>
        <Link className="button-secondary" to="/marketplace">Continue shopping</Link>
      </div>
      {error && <p className="mb-5 form-error" role="alert">{error}</p>}
      {!cart?.items?.length ? (
        <div className="rounded-2xl bg-white p-10 text-center ring-1 ring-stone-200">
          <p className="text-stone-600">Your cart is empty.</p>
          <Link className="button-primary mt-5" to="/marketplace">Browse dairy products</Link>
        </div>
      ) : <>
        <div className="space-y-4">
          {cart.items.map(({ product, quantityLitres }) => {
            const available = product ? Math.min(product.availableQuantityLitres, product.dailyQuantityLitres) : 0;
            const unavailable = !product || !product.isAvailable || available <= 0;
            const lineTotal = Math.round((product?.pricePaise ?? 0) * quantityLitres);
            return (
              <article key={product?._id ?? String(product)} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold">{product?.name ?? "Unavailable product"}</h2>
                    <p className="mt-1 text-sm text-stone-600">{product?.farmer?.name ?? "Farmer unavailable"} · <span className="capitalize">{product?.milkType}</span> milk</p>
                    <p className="mt-2 text-sm text-stone-600">{product ? `${money(product.pricePaise)} per litre · ${available} L currently available` : "This product is no longer listed."}</p>
                  </div>
                  <p className="font-semibold">Item subtotal: {money(lineTotal)}</p>
                </div>
                {unavailable ? <p className="mt-4 text-sm text-red-700">This product is no longer available. Remove it before checkout.</p> : quantityLitres > available ? <p className="mt-4 text-sm text-red-700">Only {available} L is currently available. Reduce the quantity before checkout.</p> : null}
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <span className="text-sm text-stone-600">Quantity: {quantityLitres} L</span>
                  <button className="button-secondary px-3" aria-label={`Decrease ${product?.name ?? "item"} quantity`} disabled={!product || busyId === product._id || unavailable} onClick={() => change(product._id, Math.round((quantityLitres - 0.1) * 10) / 10)}>−</button>
                  <button className="button-secondary px-3" aria-label={`Increase ${product?.name ?? "item"} quantity`} disabled={!product || busyId === product._id || unavailable || quantityLitres + 0.1 > available} onClick={() => change(product._id, Math.round((quantityLitres + 0.1) * 10) / 10)}>+</button>
                  <label className="sr-only" htmlFor={`qty-${product?._id}`}>Set quantity in litres</label>
                  <input id={`qty-${product?._id}`} className="w-24 rounded-lg border border-stone-300 px-3 py-2" type="number" min="0.1" max={available} step="0.1" value={quantityLitres} disabled={!product || busyId === product._id || unavailable} onChange={(event) => { const value = Number(event.target.value); if (value >= 0.1 && value <= available) void change(product._id, value); }} />
                  {product && <button className="ml-auto text-sm font-medium text-red-700 underline" disabled={busyId === product._id} onClick={() => void change(product._id, 0)}>Remove</button>}
                </div>
              </article>
            );
          })}
        </div>
        <div className="mt-6 rounded-2xl bg-emerald-950 p-6 text-white">
          <div className="flex justify-between text-lg font-semibold"><span>Subtotal and total</span><span>{money(subtotalPaise)}</span></div>
          <p className="mt-2 text-sm text-emerald-100">The current checkout API adds no delivery fee. Stock is checked again when you submit your order.</p>
          {stockIssue ? <button className="button-secondary mt-5" disabled>Proceed to checkout</button> : <Link className="button-primary mt-5" to="/checkout">Proceed to checkout</Link>}
          {stockIssue && <p className="mt-3 text-sm text-amber-100">Resolve unavailable or over-stock items before checkout.</p>}
        </div>
      </>}
    </section>
  );
}
