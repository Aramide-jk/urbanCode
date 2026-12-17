import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
const uuid = z.string().uuid();
const quantity = z.number().finite().positive().max(999999999).refine(v => Math.abs(v * 1000 - Math.round(v * 1000)) < 0.000001);
const money = z.number().finite().positive().max(99999999999999.99).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 0.000001);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => { const d = new Date(`${v}T00:00:00.000Z`); return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === v; });
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create_supplier"), name: z.string().trim().min(2).max(160), contactName: z.string().trim().max(160).default(""), phone: z.string().trim().max(40).default(""), idempotencyKey: uuid }).strict(),
  z.object({ action: z.literal("set_pm_limit"), limitNgn: money.nullable() }).strict(),
  z.object({ action: z.literal("create_order"), projectId: uuid, supplierId: uuid, lines: z.array(z.object({ requestItemId: uuid, quantity, unitPriceNgn: money }).strict()).min(1).max(50), notes: z.string().trim().max(1000).default(""), idempotencyKey: uuid }).strict(),
  z.object({ action: z.literal("decide_order"), orderId: uuid, decision: z.enum(["approve", "reject"]), reason: z.string().trim().max(1000).default(""), idempotencyKey: uuid }).strict(),
  z.object({ action: z.literal("record_delivery"), orderLineId: uuid, storeId: uuid, quantity, deliveredOn: date, supplierReference: z.string().trim().min(1).max(160), evidencePath: z.string().trim().min(10).max(600), idempotencyKey: uuid }).strict(),
]);

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext(); if ("response" in auth) return auth.response;
  const { supabase, membership } = auth.context;
  if (["client", "consultant"].includes(membership.role)) return apiError(403, "FORBIDDEN", "Procurement is for UrbanCode staff.");
  const projectId = new URL(request.url).searchParams.get("projectId");
  if (!projectId || !uuid.safeParse(projectId).success) return apiError(400, "INVALID_PROJECT_ID", "Choose a valid project.");
  const [suppliers, limit, orders, requests, stores] = await Promise.all([
    supabase.from("procurement_suppliers").select("id,name,contact_name,phone").eq("organization_id", membership.organization_id).order("name").limit(200),
    supabase.from("procurement_pm_limits").select("limit_ngn").eq("organization_id", membership.organization_id).maybeSingle(),
    supabase.from("purchase_orders").select("id,project_id,supplier_id,status,total_ngn,notes,created_by,approved_by,created_at,purchase_order_lines(id,request_item_id,material_id,quantity,unit_price_ngn,received_quantity,purchase_deliveries(id,store_id,quantity,delivered_on,supplier_reference,evidence_path,created_at))").eq("project_id", projectId).order("created_at", { ascending: false }).limit(100),
    supabase.from("material_requests").select("id,status,purpose,material_request_items(id,material_id,approved_quantity,fulfilled_quantity,requested_quantity,material_catalog(name,unit))").eq("project_id", projectId).in("status", ["partially_approved", "approved", "partially_fulfilled", "fulfilled"]).order("created_at", { ascending: false }).limit(100),
    supabase.from("inventory_stores").select("id,name,project_id,store_kind").eq("organization_id", membership.organization_id).or(`project_id.eq.${projectId},project_id.is.null`).order("name").limit(100),
  ]);
  for (const result of [suppliers, limit, orders, requests, stores]) if (result.error) return mapDatabaseError(result.error);
  return noStoreJson({ data: { suppliers: suppliers.data ?? [], pmLimitNgn: limit.data?.limit_ngn ?? null, orders: orders.data ?? [], requests: requests.data ?? [], stores: stores.data ?? [] } });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext(); if ("response" in auth) return auth.response;
  const { supabase, membership } = auth.context;
  if (["client", "consultant"].includes(membership.role)) return apiError(403, "FORBIDDEN", "Procurement is for UrbanCode staff.");
  let payload: unknown; try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send valid procurement details."); }
  const parsed = action.safeParse(payload); if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the supplier, order, quantity and date details.");
  const value = parsed.data;
  if (value.action === "set_pm_limit" && membership.role !== "super_admin") return apiError(403, "FORBIDDEN", "Only a Super Admin can set the purchasing limit.");
  if (value.action === "decide_order" && !["super_admin", "project_manager"].includes(membership.role)) return apiError(403, "FORBIDDEN", "Only project leadership can decide purchase orders.");
  const result = value.action === "create_supplier"
    ? await supabase.rpc("create_procurement_supplier", { _organization_id: membership.organization_id, _name: value.name, _contact_name: value.contactName, _phone: value.phone, _idempotency_key: value.idempotencyKey })
    : value.action === "set_pm_limit"
      ? await supabase.rpc("set_procurement_pm_limit", { _organization_id: membership.organization_id, _limit_ngn: value.limitNgn })
      : value.action === "create_order"
        ? await supabase.rpc("create_purchase_order", { _project_id: value.projectId, _supplier_id: value.supplierId, _lines: value.lines, _notes: value.notes, _idempotency_key: value.idempotencyKey })
        : value.action === "decide_order"
          ? await supabase.rpc("decide_purchase_order", { _order_id: value.orderId, _decision: value.decision, _reason: value.reason, _idempotency_key: value.idempotencyKey })
          : await supabase.rpc("record_purchase_delivery", { _order_line_id: value.orderLineId, _store_id: value.storeId, _quantity: value.quantity, _delivered_on: value.deliveredOn, _supplier_reference: value.supplierReference, _evidence_path: value.evidencePath, _idempotency_key: value.idempotencyKey });
  if (result.error) return mapDatabaseError(result.error);
  return noStoreJson({ data: result.data }, { status: ["create_supplier", "create_order", "record_delivery"].includes(value.action) ? 201 : 200 });
}
