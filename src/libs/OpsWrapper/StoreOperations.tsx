"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Store = { id: string; project_id: string | null; name: string; store_kind: "central" | "project" };
type Balance = { store_id: string; material_id: string; quantity: number };
type Material = { id: string; name: string; unit: string };
type Transfer = { id: string; source_store_id: string; destination_store_id: string; material_id: string;
  quantity: number; status: string; reference: string; created_at: string };
type StoreData = { stores: Store[]; balances: Balance[]; materials: Material[]; transfers: Transfer[] };

const field: React.CSSProperties = { padding: "10px 12px", border: "1px solid var(--uc-line)", borderRadius: 5,
  background: "#fff", color: "var(--uc-navy)", minWidth: 0, width: "100%" };
const action: React.CSSProperties = { padding: "10px 16px", border: 0, borderRadius: 5, background: "#81223b",
  color: "#fff", cursor: "pointer", fontWeight: 700 };

export default function StoreOperations({ projectId, canCreateStore }: { projectId: string; canCreateStore: boolean }) {
  const [data, setData] = useState<StoreData>({ stores: [], balances: [], materials: [], transfers: [] });
  const [sourceId, setSourceId] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reference, setReference] = useState("");
  const [storeName, setStoreName] = useState("");
  const [newStoreKind, setNewStoreKind] = useState<"project" | "central">("project");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const retryKey = useRef<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/stores", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || "Could not load stores.");
    const next = result.data as StoreData;
    setData(next);
    setSourceId(current => next.stores.some(store => store.id === current)
      ? current : next.stores.find(store => store.project_id === projectId)?.id ?? next.stores[0]?.id ?? "");
    setDestinationId(current => next.stores.some(store => store.id === current) ? current : "");
    setMaterialId(current => next.materials.some(material => material.id === current) ? current : next.materials[0]?.id ?? "");
  }, [projectId]);

  useEffect(() => { void load().catch(e => setError(e instanceof Error ? e.message : "Could not load stores.")); }, [load]);
  useEffect(() => { setSourceId(""); setDestinationId(""); retryKey.current = null; }, [projectId]);

  const submit = async (payload: Record<string, unknown>, success: string, resetKey = false) => {
    if (!navigator.onLine) { setError("Store changes need an internet connection."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/stores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "The store action was not accepted.");
      await load();
      if (resetKey) { retryKey.current = null; setQuantity(""); setReference(""); }
      setMessage(success);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : "The store action failed."); }
    finally { setBusy(false); }
    return false;
  };

  const createStore = () => {
    if (storeName.trim().length < 2) { setError("Enter a store name."); return; }
    void submit({ action: "create_store", projectId: newStoreKind === "project" ? projectId : null,
      name: storeName.trim() }, "Store created.").then(saved => { if (saved) setStoreName(""); });
  };
  const move = (kind: "receipt" | "create_transfer") => {
    const amount = Number(quantity);
    if (!sourceId || !materialId || !Number.isFinite(amount) || amount <= 0 || !/^\d+(\.\d{1,3})?$/.test(quantity)) {
      setError("Select a store and material, then enter a positive quantity with up to 3 decimal places."); return;
    }
    if (kind === "create_transfer" && (!destinationId || destinationId === sourceId)) {
      setError("Select a different destination store."); return;
    }
    const key = retryKey.current ?? crypto.randomUUID(); retryKey.current = key;
    void submit(kind === "receipt"
      ? { action: "receipt", storeId: sourceId, materialId, quantity: amount, reference, idempotencyKey: key }
      : { action: "create_transfer", sourceStoreId: sourceId, destinationStoreId: destinationId,
        materialId, quantity: amount, reference, idempotencyKey: key },
    kind === "receipt" ? "Receipt recorded." : "Transfer prepared. Dispatch it when stock leaves the source store.", true);
  };
  const storeNameFor = (id: string) => data.stores.find(store => store.id === id)?.name ?? "Store";
  const materialFor = (id: string) => data.materials.find(material => material.id === id);
  const selectedStore = data.stores.find(store => store.id === sourceId);
  const selectedBalances = data.balances.filter(balance => balance.store_id === sourceId);

  return <section style={{ marginTop: 24, padding: 20, border: "1px solid var(--uc-line)", borderRadius: 8, background: "#fff" }}>
    <h2 style={{ fontSize: 21, color: "var(--uc-navy)", marginBottom: 4 }}>Stores & transfers</h2>
    <p style={{ color: "var(--uc-grey)", fontSize: 12, marginBottom: 20 }}>Track stock in each store. A transfer changes the destination balance only after receipt is confirmed.</p>
    {error && <p role="alert" style={{ color: "#8f2138", marginBottom: 12 }}>{error}</p>}
    {message && <p role="status" style={{ color: "#176443", marginBottom: 12 }}>{message}</p>}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 12, marginBottom: 18 }}>
      <label>Source store<select style={field} value={sourceId} onChange={e => { setSourceId(e.target.value); retryKey.current = null; }}>
        {data.stores.map(store => <option key={store.id} value={store.id}>{store.name} {store.store_kind === "central" ? "· Central" : ""}</option>)}
      </select></label>
      <label>Material<select style={field} value={materialId} onChange={e => { setMaterialId(e.target.value); retryKey.current = null; }}>
        {data.materials.map(material => <option key={material.id} value={material.id}>{material.name} ({material.unit})</option>)}
      </select></label>
      <label>Quantity<input style={field} type="number" min="0.001" step="0.001" value={quantity} onChange={e => { setQuantity(e.target.value); retryKey.current = null; }} /></label>
      <label>Reference<input style={field} value={reference} onChange={e => { setReference(e.target.value); retryKey.current = null; }} placeholder="Waybill or transfer ref" /></label>
      <label>Destination store<select style={field} value={destinationId} onChange={e => { setDestinationId(e.target.value); retryKey.current = null; }}>
        <option value="">Choose destination</option>{data.stores.filter(store => store.id !== sourceId).map(store => <option key={store.id} value={store.id}>{store.name}</option>)}
      </select></label>
    </div>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 20 }}>
      <button style={action} disabled={busy || !sourceId} onClick={() => move("receipt")}>Record delivery</button>
      <button style={action} disabled={busy || !sourceId} onClick={() => move("create_transfer")}>Prepare transfer</button>
    </div>
    <h3 style={{ fontSize: 15, marginBottom: 8 }}>{selectedStore?.name ?? "Select a store"} balance</h3>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 22 }}>
      {selectedBalances.length ? selectedBalances.map(balance => <span key={balance.material_id} style={{ padding: "8px 10px", background: "#f5f2ee", borderRadius: 4, fontSize: 12 }}>
        {materialFor(balance.material_id)?.name ?? "Material"}: <strong>{balance.quantity} {materialFor(balance.material_id)?.unit ?? ""}</strong>
      </span>) : <span style={{ color: "var(--uc-grey)", fontSize: 12 }}>No stock recorded in this store.</span>}
    </div>
    <h3 style={{ fontSize: 15, marginBottom: 8 }}>Recent transfers</h3>
    <div style={{ display: "grid", gap: 8 }}>
      {data.transfers.length ? data.transfers.map(transfer => <div key={transfer.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: 12, border: "1px solid var(--uc-line)", borderRadius: 5 }}>
        <div><strong>{materialFor(transfer.material_id)?.name ?? "Material"} · {transfer.quantity} {materialFor(transfer.material_id)?.unit ?? ""}</strong>
          <div style={{ color: "var(--uc-grey)", fontSize: 12 }}>{storeNameFor(transfer.source_store_id)} → {storeNameFor(transfer.destination_store_id)} · {transfer.status.replaceAll("_", " ")}</div></div>
        {transfer.status === "pending_dispatch" && <button style={action} disabled={busy} onClick={() => void submit({ action: "dispatch_transfer", transferId: transfer.id }, "Stock dispatched and marked in transit.")}>Confirm dispatch</button>}
        {transfer.status === "in_transit" && <button style={action} disabled={busy} onClick={() => void submit({ action: "receive_transfer", transferId: transfer.id }, "Receipt confirmed. Destination balance updated.")}>Confirm receipt</button>}
      </div>) : <p style={{ color: "var(--uc-grey)", fontSize: 12 }}>No transfers yet.</p>}
    </div>
    {canCreateStore && <div style={{ marginTop: 20, display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>
      <label>New store name<input style={field} value={storeName} onChange={e => setStoreName(e.target.value)} placeholder="e.g. North wing store" /></label>
      <label>Store type<select style={field} value={newStoreKind} onChange={e => setNewStoreKind(e.target.value as "project" | "central")}>
        <option value="project">This project</option><option value="central">Central warehouse</option>
      </select></label>
      <button style={action} disabled={busy || !projectId} onClick={createStore}>Add store</button>
    </div>}
  </section>;
}
