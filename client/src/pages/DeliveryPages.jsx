import { useCallback, useEffect, useState } from "react";
import { getApiErrorMessage } from "../services/api.js";
import { assignAdminDelivery, listAdminDeliveryAssignments, listPartnerDeliveries, sendPartnerDeliveryLocation, updatePartnerDeliveryStatus } from "../services/deliveryService.js";

const nextAction = {
  assigned: ["accepted", "Accept delivery"],
  accepted: ["pickedUp", "Mark picked up"],
  pickedUp: ["inTransit", "Start delivery"],
  inTransit: ["delivered", "Mark delivered"],
};
const statusLabels = {
  assigned: "Assigned",
  accepted: "Accepted",
  pickedUp: "Picked up",
  inTransit: "Out for delivery",
  delivered: "Delivered",
};

function Metric({ label, value }) {
  return <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200"><p className="text-sm text-stone-500">{label}</p><p className="mt-2 text-3xl font-bold">{value}</p></article>;
}

function LocationSharing({ deliveryId }) {
  const [sharing, setSharing] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!sharing) return undefined;
    if (!navigator.geolocation) {
      setMessage("Location sharing is not available in this browser.");
      setSharing(false);
      return undefined;
    }
    let lastSentAt = 0;
    const watchId = navigator.geolocation.watchPosition(async ({ coords }) => {
      if (Date.now() - lastSentAt < 6000) return;
      lastSentAt = Date.now();
      try {
        await sendPartnerDeliveryLocation(deliveryId, {
          longitude: coords.longitude,
          latitude: coords.latitude,
          ...(Number.isFinite(coords.accuracy) ? { accuracyMetres: Math.round(coords.accuracy) } : {}),
        });
        setMessage("Your location is being shared with the customer.");
      } catch (error) {
        setMessage(getApiErrorMessage(error));
      }
    }, (error) => setMessage(error.message || "Location permission was denied."), { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
    return () => navigator.geolocation.clearWatch(watchId);
  }, [deliveryId, sharing]);

  return <div className="mt-4 rounded-xl bg-stone-50 p-4"><button className="button-secondary" onClick={() => { setMessage(""); setSharing((value) => !value); }}>{sharing ? "Stop sharing location" : "Share live location"}</button>{message && <p className="mt-2 text-sm text-stone-600" role="status">{message}</p>}<p className="mt-2 text-xs text-stone-500">Location is shared only while this delivery is active. Recent location data expires automatically.</p></div>;
}

function DeliveryCard({ delivery, onTransition, busy }) {
  const order = delivery.order;
  if (!order) return null;
  const action = nextAction[delivery.status];
  const address = order.deliveryAddress;
  return <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">Order {order._id}</h3><p className="mt-1 text-sm text-stone-500">Placed {new Date(order.createdAt).toLocaleString()}</p></div><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">{statusLabels[delivery.status] ?? delivery.status}</span></header>
    {delivery.pickupAddress && <p className="mt-4 rounded-lg bg-stone-50 p-3 text-sm text-stone-600"><span className="font-medium">Pickup:</span> {delivery.pickupAddress.name} · {delivery.pickupAddress.line1}, {delivery.pickupAddress.city}, {delivery.pickupAddress.state} {delivery.pickupAddress.postalCode}</p>}
    <div className="mt-4 grid gap-5 md:grid-cols-2"><section><h4 className="font-medium">Customer</h4><p className="mt-1 text-sm">{order.customer?.name || "Customer"}</p><p className="text-sm text-stone-600">{order.customer?.phone || address.phone}</p><p className="text-sm text-stone-600">{order.customer?.email}</p><h4 className="mt-4 font-medium">Drop-off address</h4><p className="mt-1 text-sm text-stone-600">{address.recipientName} · {address.phone}</p><p className="text-sm text-stone-600">{address.line1}{address.line2 ? `, ${address.line2}` : ""}, {address.city}, {address.state} {address.postalCode}</p></section><section><h4 className="font-medium">Order items</h4><ul className="mt-1 space-y-1 text-sm text-stone-600">{order.items.map((item, index) => <li key={`${item.productName}-${index}`}>{item.productName} · {item.milkType} milk · {item.quantityLitres} L</li>)}</ul><p className="mt-4 text-sm text-stone-500">Order status: {order.status}</p></section></div>
    {action && <div className="mt-4 flex flex-wrap gap-3"><button className="button-primary" disabled={busy} onClick={() => void onTransition(delivery, action[0])}>{busy ? "Saving…" : action[1]}</button></div>}
    { ["accepted", "pickedUp", "inTransit"].includes(delivery.status) && <LocationSharing deliveryId={delivery._id} /> }
    {delivery.status === "delivered" && <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Completed {delivery.deliveredAt ? new Date(delivery.deliveredAt).toLocaleString() : ""}</p>}
  </article>;
}

export function DeliveryDashboardPage() {
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setDeliveries(await listPartnerDeliveries()); }
    catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const pending = deliveries.filter((delivery) => delivery.status === "assigned");
  const active = deliveries.filter((delivery) => ["accepted", "pickedUp", "inTransit"].includes(delivery.status));
  const completed = deliveries.filter((delivery) => delivery.status === "delivered");
  async function transition(delivery, status) {
    setBusyId(delivery._id);
    setError("");
    try {
      await updatePartnerDeliveryStatus(delivery._id, status);
      await load();
    } catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setBusyId(""); }
  }
  const section = (title, rows, empty) => <section className="space-y-3"><h2 className="text-xl font-semibold">{title}</h2>{rows.length ? <div className="space-y-4">{rows.map((delivery) => <DeliveryCard key={delivery._id} delivery={delivery} onTransition={transition} busy={busyId === delivery._id} />)}</div> : <p className="rounded-xl bg-white p-5 text-sm text-stone-600 ring-1 ring-stone-200">{empty}</p>}</section>;
  return <div className="mx-auto max-w-6xl space-y-8"><header><p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-800">Delivery partner</p><h1 className="mt-2 text-3xl font-bold">My deliveries</h1><p className="mt-2 text-stone-600">Review your assignments, update delivery milestones and share your location during active deliveries.</p></header>{error && <p className="form-error" role="alert">{error}</p>}{loading ? <p role="status">Loading your deliveries…</p> : <><section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Total assigned" value={deliveries.length} /><Metric label="Pending" value={pending.length} /><Metric label="Active" value={active.length} /><Metric label="Completed" value={completed.length} /></section>{section("Assigned deliveries", pending, "No deliveries are waiting for acceptance.")}{section("Active delivery", active, "You have no active deliveries.")}{section("Delivery history", completed, "Completed deliveries will appear here.")}</>}</div>;
}

export function AdminDeliveryAssignmentsPage() {
  const [data, setData] = useState({ orders: [], deliveryPartners: [] });
  const [selected, setSelected] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    setError("");
    try {
      setData(await listAdminDeliveryAssignments());
    } catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function assign(order) {
    if (!selected[order.id]) { setError("Select an active delivery partner first."); return; }
    setBusyId(order.id);
    setError("");
    setNotice("");
    try {
      await assignAdminDelivery(order.id, selected[order.id]);
      setNotice(`Delivery assigned for order ${order.id}.`);
      await load();
    } catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setBusyId(""); }
  }
  return <section className="space-y-5"><div><h2 className="text-2xl font-bold">Delivery assignment</h2><p className="mt-1 text-stone-600">Assign pickup ready orders to active delivery partners and review delivery progress.</p></div>{notice && <p className="form-success" role="status">{notice}</p>}{error && <p className="form-error" role="alert">{error}</p>}{loading ? <p role="status">Loading delivery assignments…</p> : data.orders.length ? <div className="space-y-4">{data.orders.map((order) => <article key={order.id} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">Order {order.id}</h3><p className="mt-1 text-sm text-stone-600">{order.customer?.name} · {order.customer?.phone || order.deliveryAddress.phone}</p><p className="text-sm text-stone-600">{order.deliveryAddress.line1}, {order.deliveryAddress.city}, {order.deliveryAddress.state}</p><p className="mt-2 text-sm">{order.items.map((item) => `${item.productName} (${item.quantityLitres} L)`).join(" · ")}</p></div><div className="text-right text-sm"><p>Order: {order.status}</p><p className="mt-1">Delivery: {order.delivery ? `${order.delivery.status} · ${order.delivery.partner?.name ?? "Partner unavailable"}` : "Unassigned"}</p></div></div>{!order.delivery && order.status === "ReadyForPickup" && <div className="mt-4 flex flex-wrap gap-3"><select aria-label={`Delivery partner for order ${order.id}`} className="form-input max-w-sm" value={selected[order.id] ?? ""} onChange={(event) => setSelected({ ...selected, [order.id]: event.target.value })}><option value="">Select active delivery partner</option>{data.deliveryPartners.map((partner) => <option key={partner._id} value={partner._id}>{partner.name} · {partner.email}</option>)}</select><button className="button-primary" disabled={busyId === order.id || !data.deliveryPartners.length} onClick={() => void assign(order)}>{busyId === order.id ? "Assigning…" : "Assign delivery"}</button></div>}</article>)}</div> : <p className="rounded-xl bg-white p-6 text-stone-600 ring-1 ring-stone-200">No orders are ready for pickup and no delivery assignments are in progress.</p>}</section>;
}
