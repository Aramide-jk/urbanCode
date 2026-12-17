import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

const uuid = z.string().uuid();
const quantity = z.number().finite().positive().max(999999999).refine(value =>
  Math.abs(value * 1000 - Math.round(value * 1000)) < 0.000001,
);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create_store"), projectId: uuid.nullable(), name: z.string().trim().min(2).max(120) }).strict(),
  z.object({ action: z.literal("receipt"), storeId: uuid, materialId: uuid, quantity, idempotencyKey: uuid,
    reference: z.string().trim().max(160).optional(), notes: z.string().trim().max(1000).optional() }).strict(),
  z.object({ action: z.literal("create_transfer"), sourceStoreId: uuid, destinationStoreId: uuid,
    materialId: uuid, quantity, idempotencyKey: uuid, reference: z.string().trim().max(160).optional(),
    notes: z.string().trim().max(1000).optional() }).strict(),
  z.object({ action: z.literal("dispatch_transfer"), transferId: uuid }).strict(),
  z.object({ action: z.literal("receive_transfer"), transferId: uuid }).strict(),
]);

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  if (!["super_admin", "project_manager", "storekeeper", "site_manager", "site_engineer"].includes(auth.context.membership.role))
    return apiError(403, "FORBIDDEN", "You do not have store access.");
  const projectId = new URL(request.url).searchParams.get("projectId");
  if (projectId && !uuid.safeParse(projectId).success)
    return apiError(400, "INVALID_PROJECT_ID", "Choose a valid project.");
  const db = auth.context.supabase;
  let storesQuery = db.from("inventory_stores").select("*").eq("organization_id", auth.context.membership.organization_id).order("name");
  if (projectId) storesQuery = storesQuery.eq("project_id", projectId);
  const { data: stores, error: storesError } = await storesQuery;
  if (storesError) return mapDatabaseError(storesError);
  const ids = (stores ?? []).map(store => store.id);
  if (!ids.length) return noStoreJson({ data: { stores: [], balances: [], transfers: [], materials: [] } });
  const [balancesResult, transfersResult, materialsResult] = await Promise.all([
    db.from("inventory_store_balances").select("*").in("store_id", ids),
    db.from("stock_transfers").select("*").eq("organization_id", auth.context.membership.organization_id)
      .or(`source_store_id.in.(${ids.join(",")}),destination_store_id.in.(${ids.join(",")})`)
      .order("created_at", { ascending: false }).limit(200),
    db.from("material_catalog").select("id,name,unit,active").eq("organization_id", auth.context.membership.organization_id)
      .eq("active", true).order("name"),
  ]);
  if (balancesResult.error) return mapDatabaseError(balancesResult.error);
  if (transfersResult.error) return mapDatabaseError(transfersResult.error);
  if (materialsResult.error) return mapDatabaseError(materialsResult.error);
  return noStoreJson({ data: { stores, balances: balancesResult.data ?? [], transfers: transfersResult.data ?? [], materials: materialsResult.data ?? [] } });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const role = auth.context.membership.role;
  if (!["super_admin", "project_manager", "storekeeper"].includes(role))
    return apiError(403, "FORBIDDEN", "Only project leadership and assigned storekeepers can manage stock.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send valid store details."); }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the store, material, and quantity details.");
  const value = parsed.data;
  if (value.action === "create_store" && !["super_admin", "project_manager"].includes(role))
    return apiError(403, "FORBIDDEN", "Only project leadership can create stores.");
  const db = auth.context.supabase;
  const result = value.action === "create_store"
    ? await db.rpc("create_inventory_store", { _project_id: value.projectId, _name: value.name })
    : value.action === "receipt"
      ? await db.rpc("record_store_receipt", { _store_id: value.storeId, _material_id: value.materialId,
        _quantity: value.quantity, _idempotency_key: value.idempotencyKey, _reference: value.reference ?? "", _notes: value.notes ?? "" })
      : value.action === "create_transfer"
        ? await db.rpc("create_stock_transfer", { _source_store_id: value.sourceStoreId,
          _destination_store_id: value.destinationStoreId, _material_id: value.materialId,
          _quantity: value.quantity, _reference: value.reference ?? "", _notes: value.notes ?? "",
          _idempotency_key: value.idempotencyKey })
        : value.action === "dispatch_transfer"
          ? await db.rpc("dispatch_stock_transfer", { _transfer_id: value.transferId })
          : await db.rpc("receive_stock_transfer", { _transfer_id: value.transferId });
  if (result.error) return mapDatabaseError(result.error);
  return noStoreJson({ data: result.data }, { status: value.action === "create_store" || value.action === "create_transfer" ? 201 : 200 });
}
