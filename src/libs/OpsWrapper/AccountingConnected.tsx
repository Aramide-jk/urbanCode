"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Project = { id: string; title: string; location: string };
type Supplier = { id: string; name: string };
type Order = { id: string; supplier_id: string; total_ngn: number; status: string };
type Reversal = { id: string; reason: string; created_at: string };
type Payment = { id: string; amount_ngn: number; paid_on: string; method: string; reference: string; evidence_path: string; supplier_invoice_payment_reversals: Reversal[] };
type Invoice = { id: string; supplier_id: string; purchase_order_id: string | null; invoice_number: string; issued_on: string; due_on: string; category: string; amount_ngn: number; paid_amount_ngn: number; description: string; evidence_path: string; status: string; created_by: string; supplier_invoice_payments: Payment[] };
type Data = { invoices: Invoice[]; suppliers: Supplier[]; orders: Order[] };
type ErrorBody = { error?: { message?: string } };
const panel: React.CSSProperties = { background: "#fffdf9", border: "1px solid #dedbd5", borderRadius: 10, padding: 22 };
const field: React.CSSProperties = { display: "grid", gap: 6, color: "#15283a", fontWeight: 600, fontSize: 13 };
const input: React.CSSProperties = { width: "100%", minHeight: 40, border: "1px solid #d8d4cd", borderRadius: 6, background: "white", color: "#15283a", padding: "8px 10px", font: "inherit" };
const button: React.CSSProperties = { minHeight: 42, border: 0, borderRadius: 6, background: "#81213d", color: "white", padding: "9px 16px", fontWeight: 700, cursor: "pointer" };
const grid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: 16 };
const money = (v: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(v);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const key = () => crypto.randomUUID();
const categories = ["materials", "labour", "equipment", "transportation", "professional_fees", "general_site_costs"] as const;
const pretty = (v: string) => v.replaceAll("_", " ").replace(/\b\w/g, ch => ch.toUpperCase());

async function postJson(payload: unknown) {
  const response = await fetch("/api/accounting", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), cache: "no-store" });
  const body = await response.json() as ErrorBody;
  if (!response.ok) throw new Error(body.error?.message || "The accounting action could not be completed.");
  return body;
}

async function upload(kind: "invoice" | "payment", projectId: string, invoiceId: string, idempotencyKey: string, file: File) {
  const form = new FormData(); form.set("kind", kind); form.set("projectId", projectId); form.set("invoiceId", invoiceId); form.set("idempotencyKey", idempotencyKey); form.set("file", file);
  const response = await fetch("/api/accounting/evidence", { method: "POST", body: form });
  const body = await response.json() as { data?: { path: string } } & ErrorBody;
  if (!response.ok || !body.data?.path) throw new Error(body.error?.message || "Evidence upload failed.");
  return body.data.path;
}

export function AccountingConnected({ projects, role, membershipId }: { projects: Project[]; role: string; membershipId: string }) {
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const activeProjectId = useRef(projects[0]?.id ?? "");
  const requestSequence = useRef(0);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [purchaseOrderId, setPurchaseOrderId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [issuedOn, setIssuedOn] = useState(today);
  const [dueOn, setDueOn] = useState(today);
  const [category, setCategory] = useState<typeof categories[number]>("materials");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [invoiceEvidence, setInvoiceEvidence] = useState<File | null>(null);
  const [invoiceKey, setInvoiceKey] = useState(key);
  const [paymentInvoiceId, setPaymentInvoiceId] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [paymentEvidence, setPaymentEvidence] = useState<File | null>(null);
  const [paymentKey, setPaymentKey] = useState(key);
  const actionKeys = useRef(new Map<string, string>());

  const refresh = useCallback(async () => {
    if (activeProjectId.current !== projectId) return;
    const sequence = ++requestSequence.current;
    if (!projectId) { setData(null); return; }
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/accounting?projectId=${encodeURIComponent(projectId)}`, { cache: "no-store" });
      const body = await response.json() as { data?: Data } & ErrorBody;
      if (!response.ok || !body.data) throw new Error(body.error?.message || "Accounting records could not be loaded.");
      if (sequence === requestSequence.current && activeProjectId.current === projectId) setData(body.data);
    } catch (cause) { if (sequence === requestSequence.current && activeProjectId.current === projectId) setError(cause instanceof Error ? cause.message : "Accounting records could not be loaded."); }
    finally { if (sequence === requestSequence.current && activeProjectId.current === projectId) setLoading(false); }
  }, [projectId]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { setSupplierId(""); setPurchaseOrderId(""); setPaymentInvoiceId(""); }, [projectId]);

  const selectedPaymentInvoice = data?.invoices.find(invoice => invoice.id === paymentInvoiceId);
  const payableInvoices = useMemo(() => (data?.invoices ?? []).filter(invoice => invoice.status === "approved" && Number(invoice.amount_ngn) > Number(invoice.paid_amount_ngn)), [data]);
  const supplierName = (id: string) => data?.suppliers.find(supplier => supplier.id === id)?.name || "Supplier";
  const canDecide = role === "super_admin" || role === "project_manager";
  const stableActionKey = (id: string) => { let value = actionKeys.current.get(id); if (!value) { value = key(); actionKeys.current.set(id, value); } return value; };

  async function act(payload: unknown, success: string, actionId: string) {
    setBusy(true); setError(""); setMessage("");
    try { await postJson(payload); actionKeys.current.delete(actionId); setMessage(success); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The action could not be completed."); }
    finally { setBusy(false); }
  }

  async function createInvoice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!invoiceEvidence) { setError("Attach the supplier invoice or receipt."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const evidencePath = await upload("invoice", projectId, invoiceKey, invoiceKey, invoiceEvidence);
      await postJson({ action: "create_invoice", projectId, supplierId, purchaseOrderId: purchaseOrderId || null,
        invoiceNumber, issuedOn, dueOn, category, amountNgn: Number(amount), description, evidencePath, idempotencyKey: invoiceKey });
      setMessage("Invoice submitted for review. No expense has been posted yet.");
      setInvoiceNumber(""); setAmount(""); setDescription(""); setInvoiceEvidence(null); setInvoiceKey(key());
      const file = document.getElementById("invoice-evidence") as HTMLInputElement | null; if (file) file.value = "";
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Invoice could not be submitted."); }
    finally { setBusy(false); }
  }

  async function recordPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!paymentEvidence || !selectedPaymentInvoice) { setError("Choose an approved invoice and attach payment evidence."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const evidencePath = await upload("payment", projectId, paymentInvoiceId, paymentKey, paymentEvidence);
      await postJson({ action: "record_payment", invoiceId: paymentInvoiceId, amountNgn: Number(paymentAmount),
        paidOn, method, reference, evidencePath, idempotencyKey: paymentKey });
      setMessage("Payment recorded. The invoice balance has been updated.");
      setPaymentAmount(""); setReference(""); setPaymentEvidence(null); setPaymentKey(key());
      const file = document.getElementById("payment-evidence") as HTMLInputElement | null; if (file) file.value = "";
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Payment could not be recorded."); }
    finally { setBusy(false); }
  }

  return <div style={{ display: "grid", gap: 18, maxWidth: 1250 }}>
    <div style={{ ...panel, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
      <label style={{ ...field, minWidth: 260 }}>Project<select style={input} value={projectId} onChange={event => { activeProjectId.current = event.target.value; requestSequence.current += 1; setData(null); setProjectId(event.target.value); }}>{projects.map(project => <option key={project.id} value={project.id}>{project.title} · {project.location}</option>)}</select></label>
      <button type="button" style={{ ...button, background: "#13283b" }} disabled={loading} onClick={() => void refresh()}>Refresh records</button>
    </div>
    {!projects.length && <div style={panel}>No accounting projects are assigned to this account.</div>}
    {loading && <p role="status">Loading accounting records…</p>}
    {error && <p role="alert" style={{ margin: 0, color: "#81213d" }}>{error}</p>}
    {message && <p role="status" style={{ margin: 0, color: "#206743" }}>{message}</p>}
    {data && <>
      <div style={grid}>
        <form style={panel} onSubmit={event => void createInvoice(event)}><h2 style={{ margin: "0 0 8px", color: "#13283b", fontSize: 21 }}>Submit supplier invoice</h2>
          <p style={{ color: "#5d6870", lineHeight: 1.5 }}>An approved invoice becomes an expense. Payment is recorded separately.</p>
          <div style={{ display: "grid", gap: 12 }}>
            <label style={field}>Supplier<select required style={input} value={supplierId} onChange={event => { setSupplierId(event.target.value); setPurchaseOrderId(""); }}><option value="">Choose supplier</option>{data.suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>
            <label style={field}>Purchase order, if applicable<select style={input} value={purchaseOrderId} onChange={event => setPurchaseOrderId(event.target.value)}><option value="">No linked order</option>{data.orders.filter(order => order.supplier_id === supplierId).map(order => <option key={order.id} value={order.id}>{order.id.slice(0, 8)} · {money(Number(order.total_ngn))}</option>)}</select></label>
            <label style={field}>Supplier invoice number<input required style={input} maxLength={100} value={invoiceNumber} onChange={event => setInvoiceNumber(event.target.value)} /></label>
            <div style={grid}><label style={field}>Issue date<input required style={input} type="date" value={issuedOn} onChange={event => setIssuedOn(event.target.value)} /></label><label style={field}>Due date<input required style={input} type="date" min={issuedOn} value={dueOn} onChange={event => setDueOn(event.target.value)} /></label></div>
            <label style={field}>Expense category<select style={input} value={category} onChange={event => setCategory(event.target.value as typeof category)}>{categories.map(value => <option key={value} value={value}>{pretty(value)}</option>)}</select></label>
            <label style={field}>Invoice amount (NGN)<input required style={input} type="number" min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} /></label>
            <label style={field}>Description<textarea required minLength={3} maxLength={1000} style={{ ...input, minHeight: 70 }} value={description} onChange={event => setDescription(event.target.value)} /></label>
            <label style={field}>Invoice or receipt (PDF or photo)<input id="invoice-evidence" required style={input} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={event => setInvoiceEvidence(event.target.files?.[0] ?? null)} /></label>
            <button style={button} disabled={busy}>Submit for approval</button>
          </div>
        </form>
        <form style={panel} onSubmit={event => void recordPayment(event)}><h2 style={{ margin: "0 0 8px", color: "#13283b", fontSize: 21 }}>Record supplier payment</h2>
          <p style={{ color: "#5d6870", lineHeight: 1.5 }}>Record money actually paid. Partial payments leave an outstanding balance.</p>
          <div style={{ display: "grid", gap: 12 }}>
            <label style={field}>Approved invoice<select required style={input} value={paymentInvoiceId} onChange={event => setPaymentInvoiceId(event.target.value)}><option value="">Choose invoice</option>{payableInvoices.map(invoice => <option key={invoice.id} value={invoice.id}>{invoice.invoice_number} · {supplierName(invoice.supplier_id)} · {money(Number(invoice.amount_ngn) - Number(invoice.paid_amount_ngn))} due</option>)}</select></label>
            <label style={field}>Amount paid (NGN)<input required style={input} type="number" min="0.01" step="0.01" max={selectedPaymentInvoice ? Number(selectedPaymentInvoice.amount_ngn) - Number(selectedPaymentInvoice.paid_amount_ngn) : undefined} value={paymentAmount} onChange={event => setPaymentAmount(event.target.value)} /></label>
            <label style={field}>Payment date<input required style={input} type="date" max={today()} value={paidOn} onChange={event => setPaidOn(event.target.value)} /></label>
            <label style={field}>Payment method<input required style={input} maxLength={60} value={method} onChange={event => setMethod(event.target.value)} placeholder="Bank transfer" /></label>
            <label style={field}>Bank or transaction reference<input required style={input} maxLength={160} value={reference} onChange={event => setReference(event.target.value)} /></label>
            <label style={field}>Payment evidence (PDF or photo)<input id="payment-evidence" required style={input} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={event => setPaymentEvidence(event.target.files?.[0] ?? null)} /></label>
            <button style={button} disabled={busy || !payableInvoices.length}>Record payment</button>
          </div>
        </form>
      </div>
      <section style={panel} aria-label="Supplier invoices"><h2 style={{ margin: "0 0 14px", color: "#13283b", fontSize: 22 }}>Supplier invoices</h2>
        {!data.invoices.length && <p style={{ color: "#5d6870" }}>No invoices for this project yet.</p>}
        <div style={{ display: "grid", gap: 12 }}>{data.invoices.map(invoice => {
          const outstanding = Number(invoice.amount_ngn) - Number(invoice.paid_amount_ngn);
          return <article key={invoice.id} style={{ border: "1px solid #e4e0da", borderRadius: 7, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}><strong>{invoice.invoice_number} · {supplierName(invoice.supplier_id)}</strong><strong>{money(Number(invoice.amount_ngn))}</strong></div>
            <p style={{ color: "#5d6870", fontSize: 13 }}>{pretty(invoice.category)} · issued {invoice.issued_on} · due {invoice.due_on}</p>
            <p style={{ margin: "8px 0", color: "#15283a" }}>{invoice.description}</p>
            <a href={`/api/accounting/evidence?path=${encodeURIComponent(invoice.evidence_path)}`} target="_blank" rel="noopener noreferrer" style={{ color: "#81213d", fontWeight: 700, fontSize: 13 }}>View invoice evidence</a>
            <p style={{ color: invoice.status === "approved" ? "#206743" : "#81213d", fontWeight: 700 }}>Status: {pretty(invoice.status)}{invoice.status === "approved" ? ` · ${money(outstanding)} outstanding` : ""}</p>
            {canDecide && invoice.status === "pending_approval" && invoice.created_by !== membershipId && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" style={button} disabled={busy} onClick={() => void act({ action: "decide_invoice", invoiceId: invoice.id, decision: "approve", reason: "Verified", idempotencyKey: stableActionKey(`${invoice.id}:approve`) }, "Invoice approved; expense recorded once.", `${invoice.id}:approve`)}>Approve invoice</button>
              <button type="button" style={{ ...button, background: "#13283b" }} disabled={busy} onClick={() => { const reason = window.prompt("Reason for rejecting this invoice"); if (reason !== null) void act({ action: "decide_invoice", invoiceId: invoice.id, decision: "reject", reason, idempotencyKey: stableActionKey(`${invoice.id}:reject`) }, "Invoice rejected.", `${invoice.id}:reject`); }}>Reject</button>
            </div>}
            {canDecide && invoice.status === "approved" && Number(invoice.paid_amount_ngn) === 0 && <button type="button" style={{ ...button, background: "#13283b", marginTop: 8 }} disabled={busy} onClick={() => { const reason = window.prompt("Reason for voiding this approved invoice"); if (reason) void act({ action: "void_invoice", invoiceId: invoice.id, reason, idempotencyKey: stableActionKey(`${invoice.id}:void`) }, "Invoice voided with a linked expense reversal.", `${invoice.id}:void`); }}>Void invoice</button>}
            {invoice.supplier_invoice_payments.length > 0 && <div style={{ borderTop: "1px solid #e4e0da", marginTop: 12, paddingTop: 10 }}><strong>Payments</strong>{invoice.supplier_invoice_payments.map(payment => <div key={payment.id} style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, padding: "9px 0" }}><span>{payment.paid_on} · {payment.reference} · {money(Number(payment.amount_ngn))}{payment.supplier_invoice_payment_reversals.length ? " · reversed" : ""} · <a href={`/api/accounting/evidence?path=${encodeURIComponent(payment.evidence_path)}`} target="_blank" rel="noopener noreferrer" style={{ color: "#81213d" }}>View evidence</a></span>{canDecide && !payment.supplier_invoice_payment_reversals.length && <button type="button" style={{ ...button, minHeight: 32, background: "#13283b" }} disabled={busy} onClick={() => { const reason = window.prompt("Reason for reversing this payment"); if (reason) void act({ action: "reverse_payment", paymentId: payment.id, reason, idempotencyKey: stableActionKey(`${payment.id}:reverse`) }, "Payment reversal recorded; outstanding balance restored.", `${payment.id}:reverse`); }}>Reverse payment</button>}</div>)}</div>}
          </article>;
        })}</div>
      </section>
    </>}
  </div>;
}
