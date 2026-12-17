"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Project = { id: string; title: string; location: string };
type Supplier = { id: string; name: string; contact_name: string; phone: string };
type RequestItem = { id: string; material_id: string; approved_quantity: number; fulfilled_quantity: number; material_catalog: { name: string; unit: string } | null };
type MaterialRequest = { id: string; status: string; purpose: string; material_request_items: RequestItem[] };
type Delivery = { id: string; quantity: number; delivered_on: string; supplier_reference: string };
type OrderLine = { id: string; request_item_id: string; material_id: string; quantity: number; unit_price_ngn: number; received_quantity: number; purchase_deliveries: Delivery[] };
type Order = { id: string; supplier_id: string; status: string; total_ngn: number; created_by: string; created_at: string; purchase_order_lines: OrderLine[] };
type Store = { id: string; name: string; project_id: string | null; store_kind: string };
type Data = { suppliers: Supplier[]; pmLimitNgn: number | null; orders: Order[]; requests: MaterialRequest[]; stores: Store[] };
type ErrorBody = { error?: { message?: string } };

const panel: React.CSSProperties = { background: "#fffdf9", border: "1px solid #dedbd5", borderRadius: 10, padding: 22 };
const label: React.CSSProperties = { display: "grid", gap: 6, color: "#15283a", fontWeight: 600, fontSize: 13 };
const input: React.CSSProperties = { width: "100%", minHeight: 40, border: "1px solid #d8d4cd", borderRadius: 6, background: "white", color: "#15283a", padding: "8px 10px", font: "inherit" };
const button: React.CSSProperties = { minHeight: 42, border: 0, borderRadius: 6, background: "#81213d", color: "white", padding: "9px 16px", fontWeight: 700, cursor: "pointer" };
const grid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: 16 };
const money = (value: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(value);
const today = () => new Date().toLocaleDateString("en-CA");
const key = () => crypto.randomUUID();

async function jsonRequest(path: string, payload: unknown) {
  const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), cache: "no-store" });
  const body = await response.json() as ErrorBody;
  if (!response.ok) throw new Error(body.error?.message || "The action could not be completed.");
  return body;
}

export function ProcurementConnected({ projects, role, membershipId, procurementProjectIds, storekeepingProjectIds }: {
  projects: Project[]; role: string; membershipId: string; procurementProjectIds: string[]; storekeepingProjectIds: string[];
}) {
  const decisionKeys = useRef(new Map<string, string>());
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const activeProjectId = useRef(projects[0]?.id ?? "");
  const requestSequence = useRef(0);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [supplierKey, setSupplierKey] = useState(key);
  const [supplierId, setSupplierId] = useState("");
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [orderKey, setOrderKey] = useState(key);
  const [limit, setLimit] = useState("");
  const [deliveryLineId, setDeliveryLineId] = useState("");
  const [storeId, setStoreId] = useState("");
  const [deliveryQuantity, setDeliveryQuantity] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(today);
  const [deliveryRef, setDeliveryRef] = useState("");
  const [evidence, setEvidence] = useState<File | null>(null);
  const [deliveryKey, setDeliveryKey] = useState(key);

  const refresh = useCallback(async () => {
    if (activeProjectId.current !== projectId) return;
    const sequence = ++requestSequence.current;
    if (!projectId) { setData(null); return; }
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/procurement?projectId=${encodeURIComponent(projectId)}`, { cache: "no-store" });
      const body = await response.json() as { data?: Data } & ErrorBody;
      if (!response.ok || !body.data) throw new Error(body.error?.message || "Procurement records could not be loaded.");
      if (sequence === requestSequence.current && activeProjectId.current === projectId) setData(body.data);
    } catch (cause) { if (sequence === requestSequence.current && activeProjectId.current === projectId) setError(cause instanceof Error ? cause.message : "Procurement records could not be loaded."); }
    finally { if (sequence === requestSequence.current && activeProjectId.current === projectId) setLoading(false); }
  }, [projectId]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { setItemId(""); setDeliveryLineId(""); setStoreId(""); }, [projectId]);

  const requestItems = useMemo(() => (data?.requests ?? []).flatMap(request => request.material_request_items.map(item => ({ ...item, requestId: request.id }))).filter(item => Number(item.approved_quantity) > Number(item.fulfilled_quantity)), [data]);
  const approvedLines = useMemo(() => (data?.orders ?? []).filter(order => order.status === "approved").flatMap(order => order.purchase_order_lines.filter(line => Number(line.received_quantity) < Number(line.quantity)).map(line => ({ ...line, orderId: order.id, supplierId: order.supplier_id }))), [data]);
  const supplierNameById = (id: string) => data?.suppliers.find(s => s.id === id)?.name || "Supplier";
  const materialNameById = (id: string) => data?.requests.flatMap(request => request.material_request_items).find(item => item.material_id === id)?.material_catalog?.name || "Material";
  const selectedLine = approvedLines.find(line => line.id === deliveryLineId);
  const canBuy = ["super_admin", "project_manager", "procurement_officer"].includes(role) || procurementProjectIds.includes(projectId);
  const canReceive = ["super_admin", "project_manager", "storekeeper"].includes(role) || storekeepingProjectIds.includes(projectId);
  const canDecide = role === "super_admin" || role === "project_manager";
  const decisionKey = (id: string, decision: string) => {
    const choice = `${id}:${decision}`;
    let existing = decisionKeys.current.get(choice);
    if (!existing) { existing = key(); decisionKeys.current.set(choice, existing); }
    return existing;
  };

  async function act(payload: unknown, success: string, after?: () => void) {
    setBusy(true); setError(""); setMessage("");
    try { await jsonRequest("/api/procurement", payload); setMessage(success); after?.(); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The action could not be completed."); }
    finally { setBusy(false); }
  }

  async function submitDelivery(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedLine || !storeId || !evidence) { setError("Choose an approved line, receiving store and evidence file."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const form = new FormData(); form.set("file", evidence); form.set("orderId", selectedLine.orderId);
      form.set("storeId", storeId); form.set("idempotencyKey", deliveryKey);
      const uploaded = await fetch("/api/procurement/evidence", { method: "POST", body: form });
      const uploadBody = await uploaded.json() as { data?: { path: string } } & ErrorBody;
      if (!uploaded.ok || !uploadBody.data?.path) throw new Error(uploadBody.error?.message || "Evidence upload failed.");
      await jsonRequest("/api/procurement", { action: "record_delivery", orderLineId: deliveryLineId, storeId,
        quantity: Number(deliveryQuantity), deliveredOn: deliveryDate, supplierReference: deliveryRef,
        evidencePath: uploadBody.data.path, idempotencyKey: deliveryKey });
      setMessage("Delivery recorded. Authoritative stock has been updated.");
      setDeliveryQuantity(""); setDeliveryRef(""); setEvidence(null); setDeliveryKey(key());
      const file = document.getElementById("delivery-evidence") as HTMLInputElement | null; if (file) file.value = "";
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Delivery could not be recorded."); }
    finally { setBusy(false); }
  }

  return <div style={{ display: "grid", gap: 18, maxWidth: 1250 }}>
    <div style={{ ...panel, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
      <label style={{ ...label, minWidth: 260 }}>Project
        <select style={input} value={projectId} onChange={event => { activeProjectId.current = event.target.value; requestSequence.current += 1; setData(null); setProjectId(event.target.value); }}>{projects.map(project => <option key={project.id} value={project.id}>{project.title} · {project.location}</option>)}</select>
      </label>
      <button type="button" style={{ ...button, background: "#13283b" }} onClick={() => void refresh()} disabled={loading}>Refresh records</button>
    </div>
    {!projects.length && <div style={panel}>No projects are assigned to this account.</div>}
    {loading && <p role="status">Loading procurement records…</p>}
    {error && <p role="alert" style={{ color: "#81213d", margin: 0 }}>{error}</p>}
    {message && <p role="status" style={{ color: "#206743", margin: 0 }}>{message}</p>}
    {data && <>
      <div style={grid}>
        {canBuy && <form style={panel} onSubmit={event => { event.preventDefault(); void act({ action: "create_supplier", name: supplierName, contactName, phone, idempotencyKey: supplierKey }, "Supplier added.", () => { setSupplierName(""); setContactName(""); setPhone(""); setSupplierKey(key()); }); }}>
          <h2 style={{ margin: "0 0 12px", color: "#13283b", fontSize: 21 }}>Add supplier</h2>
          <div style={{ display: "grid", gap: 12 }}><label style={label}>Supplier name<input required minLength={2} maxLength={160} style={input} value={supplierName} onChange={event => setSupplierName(event.target.value)} /></label>
            <label style={label}>Contact name<input style={input} maxLength={160} value={contactName} onChange={event => setContactName(event.target.value)} /></label>
            <label style={label}>Phone<input style={input} maxLength={40} value={phone} onChange={event => setPhone(event.target.value)} /></label>
            <button style={button} disabled={busy}>Save supplier</button></div>
        </form>}
        {role === "super_admin" && <form style={panel} onSubmit={event => { event.preventDefault(); void act({ action: "set_pm_limit", limitNgn: limit === "" ? null : Number(limit) }, "Approval limit saved."); }}>
          <h2 style={{ margin: "0 0 12px", color: "#13283b", fontSize: 21 }}>Purchase approval limit</h2>
          <p style={{ color: "#5d6870", lineHeight: 1.5 }}>Project managers can approve orders up to this full-order amount. Leave blank for Super Admin approval on every order.</p>
          <label style={label}>Limit in NGN<input style={input} type="number" min="0.01" step="0.01" value={limit} onChange={event => setLimit(event.target.value)} placeholder={data.pmLimitNgn === null ? "Super Admin only" : String(data.pmLimitNgn)} /></label>
          <button style={{ ...button, marginTop: 12 }} disabled={busy}>Save limit</button>
        </form>}
        {canBuy && <form style={panel} onSubmit={event => { event.preventDefault(); void act({ action: "create_order", projectId, supplierId, lines: [{ requestItemId: itemId, quantity: Number(quantity), unitPriceNgn: Number(unitPrice) }], notes: orderNotes, idempotencyKey: orderKey }, "Purchase order sent for approval.", () => { setQuantity(""); setUnitPrice(""); setOrderNotes(""); setOrderKey(key()); }); }}>
          <h2 style={{ margin: "0 0 12px", color: "#13283b", fontSize: 21 }}>Create purchase order</h2>
          <div style={{ display: "grid", gap: 12 }}>
            <label style={label}>Supplier<select required style={input} value={supplierId} onChange={event => setSupplierId(event.target.value)}><option value="">Choose supplier</option>{data.suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>
            <label style={label}>Approved request item<select required style={input} value={itemId} onChange={event => setItemId(event.target.value)}><option value="">Choose material</option>{requestItems.map(item => <option key={item.id} value={item.id}>{item.material_catalog?.name || "Material"} · approved {item.approved_quantity} {item.material_catalog?.unit || "units"}</option>)}</select></label>
            <div style={grid}><label style={label}>Order quantity<input required style={input} type="number" min="0.001" step="0.001" value={quantity} onChange={event => setQuantity(event.target.value)} /></label><label style={label}>Unit price (NGN)<input required style={input} type="number" min="0.01" step="0.01" value={unitPrice} onChange={event => setUnitPrice(event.target.value)} /></label></div>
            <label style={label}>Notes<input style={input} maxLength={1000} value={orderNotes} onChange={event => setOrderNotes(event.target.value)} /></label>
            <p style={{ color: "#5d6870", margin: 0 }}>Order total: {money(Number(quantity || 0) * Number(unitPrice || 0))}. Stock changes only after a confirmed delivery.</p>
            <button style={button} disabled={busy || !requestItems.length}>Send for approval</button>
          </div>
        </form>}
      </div>
      <section style={panel} aria-label="Purchase orders"><h2 style={{ margin: "0 0 14px", color: "#13283b", fontSize: 22 }}>Purchase orders</h2>
        {!data.orders.length && <p style={{ color: "#5d6870" }}>No purchase orders for this project yet.</p>}
        <div style={{ display: "grid", gap: 12 }}>{data.orders.map(order => <article key={order.id} style={{ border: "1px solid #e4e0da", borderRadius: 7, padding: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}><strong>{supplierNameById(order.supplier_id)} · {money(Number(order.total_ngn))}</strong><span style={{ color: order.status === "approved" ? "#206743" : "#81213d", fontWeight: 700 }}>{order.status === "approved" ? (order.purchase_order_lines.every(line => Number(line.received_quantity) >= Number(line.quantity)) ? "Received" : order.purchase_order_lines.some(line => Number(line.received_quantity) > 0) ? "Partially received" : "Approved · awaiting delivery") : order.status.replaceAll("_", " ")}</span></div>
          <p style={{ color: "#5d6870", fontSize: 13 }}>Order {order.id.slice(0, 8)} · {new Date(order.created_at).toLocaleDateString("en-NG")}</p>
          <ul style={{ paddingLeft: 20 }}>{order.purchase_order_lines.map(line => <li key={line.id}>{materialNameById(line.material_id)}: {line.received_quantity} / {line.quantity} received · {money(Number(line.unit_price_ngn))} per unit</li>)}</ul>
          {canDecide && order.status === "pending_approval" && order.created_by !== membershipId && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button type="button" style={button} disabled={busy} onClick={() => void act({ action: "decide_order", orderId: order.id, decision: "approve", reason: "Approved", idempotencyKey: decisionKey(order.id, "approve") }, "Purchase order approved. Commitment recorded.", () => decisionKeys.current.delete(`${order.id}:approve`))}>Approve order</button><button type="button" style={{ ...button, background: "#13283b" }} disabled={busy} onClick={() => { const reason = window.prompt("Reason for rejecting this order"); if (reason !== null) void act({ action: "decide_order", orderId: order.id, decision: "reject", reason, idempotencyKey: decisionKey(order.id, "reject") }, "Purchase order rejected.", () => decisionKeys.current.delete(`${order.id}:reject`)); }}>Reject</button></div>}
        </article>)}</div>
      </section>
      {canReceive && <form style={panel} onSubmit={event => void submitDelivery(event)}><h2 style={{ margin: "0 0 6px", color: "#13283b", fontSize: 22 }}>Record supplier delivery</h2>
        <p style={{ color: "#5d6870", lineHeight: 1.5 }}>Record only material physically received. A partial delivery leaves the balance outstanding.</p>
        <div style={grid}>
          <label style={label}>Approved order line<select required style={input} value={deliveryLineId} onChange={event => setDeliveryLineId(event.target.value)}><option value="">Choose order line</option>{approvedLines.map(line => <option key={line.id} value={line.id}>{supplierNameById(line.supplierId)} · {materialNameById(line.material_id)} · {Number(line.quantity) - Number(line.received_quantity)} outstanding</option>)}</select></label>
          <label style={label}>Receiving store<select required style={input} value={storeId} onChange={event => setStoreId(event.target.value)}><option value="">Choose store</option>{data.stores.map(store => <option key={store.id} value={store.id}>{store.name}{store.project_id ? "" : " · central"}</option>)}</select></label>
          <label style={label}>Quantity received<input required style={input} type="number" min="0.001" step="0.001" max={selectedLine ? Number(selectedLine.quantity) - Number(selectedLine.received_quantity) : undefined} value={deliveryQuantity} onChange={event => setDeliveryQuantity(event.target.value)} /></label>
          <label style={label}>Delivery date<input required style={input} type="date" max={today()} value={deliveryDate} onChange={event => setDeliveryDate(event.target.value)} /></label>
          <label style={label}>Waybill or supplier reference<input required style={input} maxLength={160} value={deliveryRef} onChange={event => setDeliveryRef(event.target.value)} /></label>
          <label style={label}>Delivery evidence (PDF or photo)<input id="delivery-evidence" required style={input} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={event => setEvidence(event.target.files?.[0] ?? null)} /></label>
        </div>
        <button style={{ ...button, marginTop: 16 }} disabled={busy || !approvedLines.length}>Confirm delivery and update stock</button>
      </form>}
    </>}
  </div>;
}
