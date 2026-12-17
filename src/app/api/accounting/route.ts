import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
});
const amount = z.number().finite().positive().max(99999999999999.99).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001);
const category = z.enum(["materials", "labour", "equipment", "transportation", "professional_fees", "general_site_costs"]);
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create_invoice"), projectId: uuid, supplierId: uuid, purchaseOrderId: uuid.nullable(), invoiceNumber: z.string().trim().min(1).max(100), issuedOn: date, dueOn: date, category, amountNgn: amount, description: z.string().trim().min(3).max(1000), evidencePath: z.string().trim().min(10).max(600), idempotencyKey: uuid }).strict(),
  z.object({ action: z.literal("decide_invoice"), invoiceId: uuid, decision: z.enum(["approve", "reject"]), reason: z.string().trim().max(1000), idempotencyKey: uuid }).strict(),
  z.object({ action: z.literal("record_payment"), invoiceId: uuid, amountNgn: amount, paidOn: date, method: z.string().trim().min(2).max(60), reference: z.string().trim().min(1).max(160), evidencePath: z.string().trim().min(10).max(600), idempotencyKey: uuid }).strict(),
  z.object({ action: z.literal("reverse_payment"), paymentId: uuid, reason: z.string().trim().min(3).max(1000), idempotencyKey: uuid }).strict(),
  z.object({ action: z.literal("void_invoice"), invoiceId: uuid, reason: z.string().trim().min(3).max(1000), idempotencyKey: uuid }).strict(),
]);

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext(); if ("response" in auth) return auth.response;
  const { supabase, membership } = auth.context;
  if (["client", "consultant"].includes(membership.role)) return apiError(403, "FORBIDDEN", "Accounting is for UrbanCode staff.");
  const projectId = new URL(request.url).searchParams.get("projectId");
  if (!projectId || !uuid.safeParse(projectId).success) return apiError(400, "INVALID_PROJECT_ID", "Choose a valid project.");
  const [invoices, suppliers, orders] = await Promise.all([
    supabase.from("supplier_invoices").select("id,organization_id,project_id,supplier_id,purchase_order_id,invoice_number,issued_on,due_on,category,amount_ngn,description,evidence_path,status,paid_amount_ngn,created_by,created_at,finance_entry_id,supplier_invoice_payments(id,amount_ngn,paid_on,method,reference,evidence_path,finance_entry_id,created_at,supplier_invoice_payment_reversals(id,reason,finance_entry_id,created_at))").eq("project_id", projectId).order("created_at", { ascending: false }).limit(200),
    supabase.from("procurement_suppliers").select("id,name,contact_name,phone").eq("organization_id", membership.organization_id).order("name").limit(200),
    supabase.from("purchase_orders").select("id,project_id,supplier_id,total_ngn,status,created_at").eq("project_id", projectId).eq("status", "approved").order("created_at", { ascending: false }).limit(100),
  ]);
  for (const result of [invoices, suppliers, orders]) if (result.error) return mapDatabaseError(result.error);
  return noStoreJson({ data: { invoices: invoices.data ?? [], suppliers: suppliers.data ?? [], orders: orders.data ?? [] } });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext(); if ("response" in auth) return auth.response;
  const { supabase, membership } = auth.context;
  if (["client", "consultant"].includes(membership.role)) return apiError(403, "FORBIDDEN", "Accounting is for UrbanCode staff.");
  let payload: unknown; try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send valid accounting details."); }
  const parsed = action.safeParse(payload); if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the invoice, amount, date, and evidence details.");
  const value = parsed.data;
  if (["decide_invoice", "reverse_payment", "void_invoice"].includes(value.action) && !["super_admin", "project_manager"].includes(membership.role)) return apiError(403, "FORBIDDEN", "Only project leadership can approve or reverse finance records.");
  const result = value.action === "create_invoice"
    ? await supabase.rpc("create_supplier_invoice", { _project_id: value.projectId, _supplier_id: value.supplierId, _purchase_order_id: value.purchaseOrderId, _invoice_number: value.invoiceNumber, _issued_on: value.issuedOn, _due_on: value.dueOn, _category: value.category, _amount_ngn: value.amountNgn, _description: value.description, _evidence_path: value.evidencePath, _idempotency_key: value.idempotencyKey })
    : value.action === "decide_invoice"
      ? await supabase.rpc("decide_supplier_invoice", { _invoice_id: value.invoiceId, _decision: value.decision, _reason: value.reason, _idempotency_key: value.idempotencyKey })
      : value.action === "record_payment"
        ? await supabase.rpc("record_supplier_invoice_payment", { _invoice_id: value.invoiceId, _amount_ngn: value.amountNgn, _paid_on: value.paidOn, _method: value.method, _reference: value.reference, _evidence_path: value.evidencePath, _idempotency_key: value.idempotencyKey })
        : value.action === "reverse_payment"
          ? await supabase.rpc("reverse_supplier_invoice_payment", { _payment_id: value.paymentId, _reason: value.reason, _idempotency_key: value.idempotencyKey })
          : await supabase.rpc("void_supplier_invoice", { _invoice_id: value.invoiceId, _reason: value.reason, _idempotency_key: value.idempotencyKey });
  if (result.error) return mapDatabaseError(result.error);
  return noStoreJson({ data: result.data }, { status: ["create_invoice", "record_payment"].includes(value.action) ? 201 : 200 });
}
