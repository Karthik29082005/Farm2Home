import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getApiErrorMessage } from "../services/api.js";
import { getCart } from "../services/marketplaceService.js";
import { cancelCustomerOrder, checkoutCustomerCart, createCustomerPaymentOrder, createDeliveryAddress, listDeliveryAddresses, reportCustomerPaymentFailure, verifyCustomerPayment } from "../services/customerOrderService.js";

function money(paise = 0) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
}

const blankAddress = { recipientName: "", phone: "", line1: "", line2: "", city: "", state: "", postalCode: "" };

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const current = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    const script = current ?? document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error("Razorpay checkout could not be loaded. Check your connection and try again."));
    };
    if (!current) document.body.appendChild(script);
  });
}

export default function CheckoutPage() {
  const [cart, setCart] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [addressForm, setAddressForm] = useState(blankAddress);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [orders, setOrders] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [error, setError] = useState("");
  const [addressError, setAddressError] = useState("");
  const [paymentBusyId, setPaymentBusyId] = useState("");
  const [paymentMessages, setPaymentMessages] = useState({});
  const [paymentAttempts, setPaymentAttempts] = useState({});
  const [failedPayments, setFailedPayments] = useState({});
  const [cancellingOrderId, setCancellingOrderId] = useState("");
  const submitLock = useRef(false);

  useEffect(() => {
    let active = true;
    Promise.all([getCart(), listDeliveryAddresses()])
      .then(([currentCart, currentAddresses]) => {
        if (!active) return;
        setCart(currentCart);
        setAddresses(currentAddresses);
        setAddressId(currentAddresses[0]?._id ?? "");
      })
      .catch((requestError) => { if (active) setError(getApiErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const subtotalPaise = useMemo(
    () => cart?.items?.reduce((sum, item) => sum + Math.round((item.product?.pricePaise ?? 0) * item.quantityLitres), 0) ?? 0,
    [cart],
  );
  const stockProblem = cart?.items?.some(({ product, quantityLitres }) => {
    const max = product ? Math.min(product.availableQuantityLitres, product.dailyQuantityLitres) : 0;
    return !product || !product.isAvailable || quantityLitres > max;
  }) ?? false;

  async function saveAddress(event) {
    event.preventDefault();
    setSavingAddress(true);
    setAddressError("");
    try {
      const fields = Object.fromEntries(Object.entries(addressForm).map(([key, value]) => [key, value.trim()]));
      const updatedAddresses = await createDeliveryAddress({ ...fields, ...(fields.line2 ? {} : { line2: undefined }) });
      const newAddress = updatedAddresses.at(-1);
      setAddresses(updatedAddresses);
      setAddressId(newAddress?._id ?? "");
      setAddressForm(blankAddress);
      setShowAddressForm(false);
    } catch (requestError) {
      setAddressError(getApiErrorMessage(requestError));
    } finally {
      setSavingAddress(false);
    }
  }

  async function submitOrder() {
    if (submitLock.current || submitting) return;
    if (!cart?.items?.length) { setError("Your cart is empty."); return; }
    if (!addressId) { setError("Choose or add a delivery address before placing your order."); return; }
    if (stockProblem) { setError("One or more cart quantities exceed current availability. Return to your cart and update them."); return; }
    submitLock.current = true;
    setSubmitting(true);
    setError("");
    try {
      const createdOrders = await checkoutCustomerCart({ addressId, paymentMethod });
      setOrders(createdOrders);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  async function payOrder(order) {
    if (paymentBusyId) return;
    setPaymentBusyId(order._id);
    setPaymentMessages((previous) => ({ ...previous, [order._id]: "Preparing secure checkout…" }));
    try {
      const payment = await createCustomerPaymentOrder(order._id);
      setPaymentAttempts((previous) => ({ ...previous, [order._id]: true }));
      await loadRazorpayCheckout();
      const checkout = new window.Razorpay({
        key: payment.keyId,
        amount: payment.amountPaise,
        currency: payment.currency,
        name: "Farm2Home",
        description: `Order ${order._id}`,
        order_id: payment.providerOrderId,
        handler: async (result) => {
          setPaymentMessages((previous) => ({ ...previous, [order._id]: "Verifying payment with the server…" }));
          try {
            const confirmed = await verifyCustomerPayment(order._id, result);
            setOrders((current) => current.map((entry) => entry._id === order._id ? confirmed : entry));
            setPaymentMessages((previous) => ({ ...previous, [order._id]: "Payment verified by Farm2Home." }));
          } catch (verifyError) {
            setPaymentMessages((previous) => ({ ...previous, [order._id]: `${getApiErrorMessage(verifyError)} Check My Orders before trying again.` }));
          } finally {
            setPaymentBusyId("");
          }
        },
        modal: { ondismiss: () => {
          setPaymentMessages((previous) => ({ ...previous, [order._id]: "Checkout closed. The order remains unpaid and stock stays reserved. You can retry payment." }));
          setPaymentBusyId("");
        } },
        theme: { color: "#166534" },
      });
      checkout.on("payment.failed", async (event) => {
        const paymentId = event.error?.metadata?.payment_id;
        if (paymentId) {
          try {
            await reportCustomerPaymentFailure(order._id, paymentId);
            setFailedPayments((previous) => ({ ...previous, [order._id]: true }));
          } catch { /* The order remains unpaid; the customer can retry or refresh its status. */ }
        }
        setPaymentMessages((previous) => ({ ...previous, [order._id]: event.error?.description || "Payment attempt failed. The order has not been marked paid." }));
        setPaymentBusyId("");
      });
      checkout.open();
    } catch (requestError) {
      const message = requestError.response ? getApiErrorMessage(requestError) : requestError.message;
      setPaymentMessages((previous) => ({ ...previous, [order._id]: message || "Payment checkout could not be opened." }));
      setPaymentBusyId("");
    }
  }

  async function cancelUnpaidOrder(order) {
    if (cancellingOrderId || !window.confirm("Cancel this unpaid order and return its reserved milk stock?")) return;
    setCancellingOrderId(order._id);
    try {
      const cancelled = await cancelCustomerOrder(order._id);
      setOrders((current) => current.map((entry) => entry._id === order._id ? cancelled : entry));
      setPaymentMessages((previous) => ({ ...previous, [order._id]: "Order cancelled. Reserved stock was returned." }));
    } catch (cancelError) {
      setPaymentMessages((previous) => ({ ...previous, [order._id]: getApiErrorMessage(cancelError) }));
    } finally {
      setCancellingOrderId("");
    }
  }

  if (loading) return <p className="mx-auto max-w-4xl py-8 text-center text-stone-600" role="status">Loading checkout…</p>;

  if (orders) return (
    <section className="mx-auto max-w-3xl rounded-2xl bg-white p-7 shadow-sm ring-1 ring-stone-200">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-800">Order submitted</p>
      <h1 className="mt-2 text-3xl font-bold">{orders[0]?.paymentMethod === "cod" ? "Your order is confirmed" : "Orders awaiting payment"}</h1>
      <p className="mt-3 text-stone-600">{orders[0]?.paymentMethod === "cod" ? "Cash on delivery is selected. No online payment was taken or verified." : "Online orders remain awaiting payment until Farm2Home verifies a captured payment."} Each farmer has a separate order and payment.</p>
      <ul className="mt-6 space-y-3">{orders.map((order) => <li key={order._id} className="rounded-xl bg-stone-50 p-4"><p className="font-semibold">Order {order._id}</p><p className="mt-1 text-sm text-stone-600">Status: {order.status} · Payment: {order.paymentStatus} · Total: {money(order.totalPaise)}</p>{order.paymentMethod === "razorpay" && order.paymentStatus === "pending" && <><button className="button-primary mt-3" type="button" disabled={!!paymentBusyId || !!cancellingOrderId} onClick={() => void payOrder(order)}>{paymentBusyId === order._id ? "Opening secure checkout…" : "Pay securely with Razorpay"}</button>{(!paymentAttempts[order._id] || failedPayments[order._id]) && <button className="button-secondary ml-2 mt-3" type="button" disabled={!!cancellingOrderId} onClick={() => void cancelUnpaidOrder(order)}>{cancellingOrderId === order._id ? "Cancelling…" : "Cancel unpaid order"}</button>}</>}{paymentMessages[order._id] && <p className="mt-2 text-sm text-stone-700" role="status">{paymentMessages[order._id]}</p>}<Link className="mt-2 inline-block text-sm font-semibold text-emerald-900 underline" to={`/orders/${order._id}`}>View order details</Link></li>)}</ul>
      <Link className="button-primary mt-6" to="/orders">Go to My Orders</Link>
    </section>
  );

  if (!cart?.items?.length) return <section className="mx-auto max-w-3xl rounded-2xl bg-white p-8 text-center ring-1 ring-stone-200"><h1 className="text-2xl font-bold">Nothing to check out</h1><p className="mt-2 text-stone-600">Your cart is empty.</p><Link className="button-primary mt-5" to="/marketplace">Browse products</Link></section>;

  return (
    <section className="mx-auto max-w-5xl">
      <div className="mb-7"><p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-800">Review and place order</p><h1 className="mt-2 text-3xl font-bold">Checkout</h1></div>
      {error && <p className="mb-5 form-error" role="alert">{error}</p>}
      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200">
            <div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Delivery address</h2><p className="mt-1 text-sm text-stone-500">Select a saved address for this order.</p></div><button className="text-sm font-semibold text-emerald-900 underline" type="button" onClick={() => setShowAddressForm(!showAddressForm)}>{showAddressForm ? "Choose saved address" : "Add address"}</button></div>
            {addresses.length > 0 && !showAddressForm ? <div className="mt-4 space-y-3">{addresses.map((address) => <label key={address._id} className={`block cursor-pointer rounded-xl border p-4 ${addressId === address._id ? "border-emerald-700 bg-emerald-50" : "border-stone-200"}`}><span className="flex gap-3"><input type="radio" name="addressId" value={address._id} checked={addressId === address._id} onChange={() => setAddressId(address._id)} /><span><strong>{address.label || address.recipientName}</strong><span className="mt-1 block text-sm text-stone-600">{address.recipientName} · {address.phone}</span><span className="mt-1 block text-sm text-stone-600">{address.line1}{address.line2 ? `, ${address.line2}` : ""}, {address.city}, {address.state} {address.postalCode}</span></span></span></label>)}</div> : null}
            {(!addresses.length || showAddressForm) && <form className="mt-4" onSubmit={saveAddress}>{addressError && <p className="mb-3 form-error" role="alert">{addressError}</p>}<div className="grid gap-3 sm:grid-cols-2">{[["recipientName", "Recipient name"], ["phone", "Phone"], ["line1", "Address line 1"], ["line2", "Address line 2 (optional)"], ["city", "City"], ["state", "State"], ["postalCode", "Postal code"]].map(([field, label]) => <label key={field} className={`form-label ${field === "line1" || field === "line2" ? "sm:col-span-2" : ""}`}>{label}<input className="form-input" required={field !== "line2"} minLength={field === "phone" ? 7 : undefined} maxLength={field === "phone" ? 24 : field === "postalCode" ? 16 : 160} value={addressForm[field]} onChange={(event) => setAddressForm({ ...addressForm, [field]: event.target.value })} /></label>)}</div><button className="button-secondary mt-4" type="submit" disabled={savingAddress}>{savingAddress ? "Saving address…" : "Save delivery address"}</button><p className="mt-2 text-xs text-stone-500">Address details are saved to your account using the existing address service.</p></form>}
          </section>
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200"><h2 className="text-lg font-semibold">Payment method</h2><div className="mt-4 space-y-3">{[["cod", "Cash on delivery", "Pay the farmer when your order arrives."], ["razorpay", "Razorpay test checkout", "Use Razorpay test mode. Payment is confirmed only after server verification."]].map(([value, label, detail]) => <label key={value} className={`block cursor-pointer rounded-xl border p-4 ${paymentMethod === value ? "border-emerald-700 bg-emerald-50" : "border-stone-200"}`}><span className="flex gap-3"><input type="radio" name="paymentMethod" value={value} checked={paymentMethod === value} onChange={() => setPaymentMethod(value)} /><span><strong>{label}</strong><span className="mt-1 block text-sm text-stone-600">{detail}</span></span></span></label>)}</div></section>
        </div>
        <aside className="h-fit rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200"><h2 className="text-lg font-semibold">Order summary</h2><ul className="mt-4 divide-y divide-stone-100">{cart.items.map(({ product, quantityLitres }) => <li key={product?._id ?? String(product)} className="py-3"><div className="flex justify-between gap-3 text-sm"><span className="font-medium">{product?.name ?? "Unavailable product"}</span><span>{money(Math.round((product?.pricePaise ?? 0) * quantityLitres))}</span></div><p className="mt-1 text-xs text-stone-500">{product?.milkType} milk · {product?.farmer?.name} · {quantityLitres} L at {money(product?.pricePaise)} / L</p></li>)}</ul><div className="mt-4 flex justify-between border-t border-stone-200 pt-4 font-bold"><span>Total</span><span>{money(subtotalPaise)}</span></div><p className="mt-2 text-xs text-stone-500">No delivery fee is included by the current API.</p>{stockProblem && <p className="mt-4 form-error">Availability changed. Go back to your cart and correct the quantities.</p>}<button className="button-primary mt-5 w-full" type="button" disabled={submitting || stockProblem || !addressId} onClick={() => void submitOrder()}>{submitting ? "Submitting order…" : "Place order"}</button><Link className="mt-4 inline-block text-sm font-medium text-emerald-900 underline" to="/cart">Back to cart</Link></aside>
      </div>
    </section>
  );
}
