import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { getApiErrorMessage } from "../services/api.js";
import { getFarmer } from "../services/marketplaceService.js";
import { getCustomerOrder, getOrderTraceability, listCustomerOrders } from "../services/customerOrderService.js";
import { getCustomerDeliveryTracking } from "../services/deliveryService.js";

function money(paise = 0) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
}

function Status({ value }) {
  const positive = ["Confirmed", "Accepted", "Preparing", "ReadyForPickup", "Delivered", "paid"].includes(value);
  return <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${positive ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>{value}</span>;
}

function OrderCard({ order }) {
  return <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">Order {order._id}</h2><p className="mt-1 text-sm text-stone-500">Placed {new Date(order.createdAt).toLocaleString()}</p></div><div className="flex flex-wrap gap-2"><Status value={order.status} /><Status value={`Payment ${order.paymentStatus}`} /></div></div><ul className="mt-4 space-y-2">{order.items.map((item, index) => <li key={`${item.product}-${index}`} className="flex flex-wrap justify-between gap-2 text-sm"><span>{item.productName} · {item.milkType} milk · {item.quantityLitres} L</span><span>{money(item.lineTotalPaise)}</span></li>)}</ul><div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4"><span className="font-semibold">Total {money(order.totalPaise)}</span><Link className="text-sm font-semibold text-emerald-900 underline" to={`/orders/${order._id}`}>View details and refresh status</Link></div></article>;
}

export function CustomerOrderHistoryPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async (isRefresh = false) => {
    setError("");
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try { setOrders(await listCustomerOrders()); }
    catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return <section className="mx-auto max-w-5xl">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-800">Customer account</p><h1 className="mt-2 text-3xl font-bold">My Orders</h1><p className="mt-2 text-stone-600">Refresh this page to check for farmer status updates.</p></div><button className="button-secondary" disabled={loading || refreshing} onClick={() => void load(true)}>{refreshing ? "Refreshing…" : "Refresh orders"}</button></div>
    {error && <p className="mb-5 form-error" role="alert">{error}</p>}
    {loading ? <p className="py-10 text-center text-stone-600" role="status">Loading your orders…</p> : orders.length === 0 ? <div className="rounded-2xl bg-white p-10 text-center text-stone-600 ring-1 ring-stone-200"><p>You have not placed any orders yet.</p><Link className="button-primary mt-5" to="/marketplace">Browse dairy products</Link></div> : <div className="space-y-4">{orders.map((order) => <OrderCard key={order._id} order={order} />)}</div>}
  </section>;
}

function DeliveryTracking({ delivery }) {
  const labels = [
    ["assignedAt", "Assigned"],
    ["acceptedAt", "Accepted"],
    ["pickedUpAt", "Picked up"],
    ["startedAt", "Out for delivery"],
    ["deliveredAt", "Delivered"],
  ];
  const coordinates = delivery?.location?.location?.coordinates;
  const center = coordinates ? [coordinates[1], coordinates[0]] : null;
  return <article className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-semibold">Delivery tracking</h2><p className="mt-1 text-sm text-stone-500">Updates refresh automatically every 15 seconds.</p></div><Status value={delivery?.status ? delivery.status.replace(/([A-Z])/g, " $1") : "Not assigned"} /></div>
    {delivery ? <><ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{labels.map(([field, label]) => <li key={field} className={`rounded-xl p-3 text-sm ${delivery[field] ? "bg-emerald-50 text-emerald-900" : "bg-stone-50 text-stone-400"}`}><p className="font-semibold">{label}</p><p className="mt-1">{delivery[field] ? new Date(delivery[field]).toLocaleString() : "Waiting"}</p></li>)}</ol>{center && <section className="mt-5"><h3 className="font-medium">Courier location</h3><p className="mt-1 text-sm text-stone-500">Last updated {new Date(delivery.location.recordedAt).toLocaleString()}{delivery.location.accuracyMetres ? ` · accuracy ±${Math.round(delivery.location.accuracyMetres)} m` : ""}</p><MapContainer key={delivery.location.recordedAt} center={center} zoom={14} scrollWheelZoom={false} className="mt-3 h-72 w-full rounded-xl"><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" /><CircleMarker center={center} radius={9} pathOptions={{ color: "#047857", fillColor: "#10b981", fillOpacity: 0.9 }}><Tooltip>Delivery partner&apos;s latest shared location</Tooltip></CircleMarker></MapContainer></section>}</> : <p className="mt-4 text-sm text-stone-600">A delivery partner has not been assigned to this order yet.</p>}
  </article>;
}

export function CustomerOrderDetailsPage() {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [farmer, setFarmer] = useState(null);
  const [trace, setTrace] = useState(null);
  const [delivery, setDelivery] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [traceError, setTraceError] = useState("");

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    setTraceError("");
    try {
      const currentOrder = await getCustomerOrder(orderId);
      setOrder(currentOrder);
      const [farmerResult, traceResult] = await Promise.allSettled([
        getFarmer(currentOrder.farmer),
        getOrderTraceability(orderId),
      ]);
      setFarmer(farmerResult.status === "fulfilled" ? farmerResult.value : null);
      try { setDelivery(await getCustomerDeliveryTracking(orderId)); }
      catch { setDelivery(null); }
      if (traceResult.status === "fulfilled") setTrace(traceResult.value);
      else { setTrace(null); setTraceError(getApiErrorMessage(traceResult.reason)); }
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
      setOrder(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orderId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const timer = window.setInterval(async () => {
      try { setDelivery(await getCustomerDeliveryTracking(orderId)); }
      catch { /* Retain the last authorized snapshot if the tracking request temporarily fails. */ }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [orderId]);

  if (loading) return <p role="status" className="mx-auto max-w-4xl">Loading order details…</p>;
  if (error || !order) return <section className="mx-auto max-w-4xl"><p role="alert" className="form-error">{error || "Order was not found."}</p><Link className="mt-4 inline-block text-emerald-900 underline" to="/orders">Back to My Orders</Link></section>;

  return <section className="mx-auto max-w-4xl space-y-5">
    <DeliveryTracking delivery={delivery} />
    <div className="flex flex-wrap items-end justify-between gap-3"><div><Link className="text-sm font-semibold text-emerald-900 underline" to="/orders">← My Orders</Link><h1 className="mt-3 text-3xl font-bold">Order details</h1><p className="mt-1 break-all text-sm text-stone-500">{order._id}</p></div><button className="button-secondary" disabled={refreshing} onClick={() => void load(true)}>{refreshing ? "Refreshing…" : "Refresh status"}</button></div>
    <article className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200"><div className="flex flex-wrap justify-between gap-3"><div><h2 className="font-semibold">Placed {new Date(order.createdAt).toLocaleString()}</h2><p className="mt-1 text-sm text-stone-500">Payment method: {order.paymentMethod}</p></div><div className="flex flex-wrap gap-2"><Status value={order.status} /><Status value={`Payment ${order.paymentStatus}`} /></div></div><ul className="mt-5 divide-y divide-stone-100">{order.items.map((item, index) => <li key={`${item.product}-${index}`} className="flex flex-wrap justify-between gap-3 py-3"><span>{item.productName} · {item.milkType} milk · {item.quantityLitres} L × {money(item.unitPricePaise)} / L</span><span className="font-medium">{money(item.lineTotalPaise)}</span></li>)}</ul><div className="flex justify-between border-t border-stone-200 pt-4 text-lg font-bold"><span>Order total</span><span>{money(order.totalPaise)}</span></div></article>
    <article className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200"><h2 className="text-lg font-semibold">Farmer</h2>{farmer?.farm?.farmer ? <><p className="mt-2 font-medium">{farmer.farm.farmer.name}</p><p className="mt-1 text-sm text-stone-600">{farmer.farm.name} · {farmer.farm.address.city}, {farmer.farm.address.state}</p></> : <p className="mt-2 text-sm text-stone-600">Public farmer details are currently unavailable.</p>}</article>
    <article className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200"><h2 className="text-lg font-semibold">Delivery address</h2><p className="mt-2 text-sm text-stone-600">{order.deliveryAddress.recipientName} · {order.deliveryAddress.phone}</p><p className="mt-1 text-sm text-stone-600">{order.deliveryAddress.line1}{order.deliveryAddress.line2 ? `, ${order.deliveryAddress.line2}` : ""}, {order.deliveryAddress.city}, {order.deliveryAddress.state} {order.deliveryAddress.postalCode}</p></article>
    <article className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200"><h2 className="text-lg font-semibold">Batch and quality traceability</h2><p className="mt-1 text-sm text-stone-500">Loaded through the order-authorized traceability API.</p>{traceError && <p className="mt-4 form-error" role="alert">Traceability is unavailable: {traceError}</p>}{trace?.items?.length ? <div className="mt-4 space-y-4">{trace.items.map((item, index) => <section key={`${item.productName}-${index}`} className="rounded-xl bg-stone-50 p-4"><h3 className="font-semibold">{item.productName} · {item.milkType} milk · {item.quantityLitres} L</h3>{item.batches.map(({ batch, quantityLitres }, batchIndex) => batch ? <div key={`${batch.batchId}-${batchIndex}`} className="mt-3 border-t border-stone-200 pt-3"><p className="text-sm font-medium">Batch {batch.batchId} · {quantityLitres} L · collected {new Date(batch.collectedAt).toLocaleString()}</p>{batch.handlingInformation && <p className="mt-1 text-sm text-stone-600">Handling: {batch.handlingInformation}</p>}{batch.qualityReports?.length ? <ul className="mt-3 space-y-3">{batch.qualityReports.map((report) => <li key={report._id} className="rounded-lg bg-white p-3"><div className="flex flex-wrap justify-between gap-2 text-sm"><span>Quality report · tested {new Date(report.testedAt).toLocaleDateString()}</span><Status value={report.status} /></div>{report.reviewNote && <p className="mt-2 text-sm text-stone-600">Review note: {report.reviewNote}</p>}<ul className="mt-2 space-y-1 text-sm text-stone-600">{report.testDetails?.map((detail, detailIndex) => <li key={`${detail.name}-${detailIndex}`}>{detail.name}: {detail.value}{detail.unit ? ` ${detail.unit}` : ""}</li>)}</ul></li>)}</ul> : <p className="mt-2 text-sm text-stone-500">No quality reports are available for this batch.</p>}</div> : <p key={`missing-${batchIndex}`} className="mt-3 text-sm text-stone-500">Batch details are unavailable.</p>)}</section>)}</div> : !traceError && <p className="mt-4 text-sm text-stone-600">No traceability data is available for this order yet.</p>}</article>
  </section>;
}
