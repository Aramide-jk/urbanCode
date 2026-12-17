import { createHash } from "node:crypto";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

function fileType(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return { mime: "application/pdf", ext: "pdf" };
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return { mime: "image/png", ext: "png" };
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return { mime: "image/webp", ext: "webp" };
  return null;
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext(); if ("response" in auth) return auth.response;
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("multipart/form-data;")) return apiError(415, "MULTIPART_REQUIRED", "Send the delivery evidence as multipart/form-data.");
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_FILE_BYTES + 65536) return apiError(413, "FILE_TOO_LARGE", "Evidence must be 10 MB or less.");
  let form: FormData; try { form = await request.formData(); } catch { return apiError(400, "INVALID_MULTIPART", "The evidence upload could not be read."); }
  const keys = Array.from(form.keys());
  if (keys.length !== 4 || !["file", "orderId", "storeId", "idempotencyKey"].every(key => keys.includes(key))) return apiError(400, "INVALID_FIELDS", "Provide one file, orderId, storeId and idempotencyKey.");
  const [orderId, storeId, idempotencyKey, file] = [form.get("orderId"), form.get("storeId"), form.get("idempotencyKey"), form.get("file")];
  if (typeof orderId !== "string" || !UUID.test(orderId) || typeof storeId !== "string" || !UUID.test(storeId) || typeof idempotencyKey !== "string" || !UUID.test(idempotencyKey) || !(file instanceof File)) return apiError(400, "INVALID_FIELDS", "Choose an approved order, store and evidence file.");
  if (file.size < 1 || file.size > MAX_FILE_BYTES) return apiError(413, "FILE_SIZE", "Evidence must be between 1 byte and 10 MB.");
  const allBytes = new Uint8Array(await file.arrayBuffer());
  const detected = fileType(allBytes);
  if (!detected || (file.type && file.type.toLowerCase() !== detected.mime)) return apiError(400, "FILE_TYPE", "Upload a valid PDF, JPEG, PNG or WebP file.");
  const db = auth.context.supabase;
  const { data: order, error: orderError } = await db.from("purchase_orders").select("id,project_id,organization_id,status").eq("id", orderId).eq("organization_id", auth.context.membership.organization_id).maybeSingle();
  if (orderError) return mapDatabaseError(orderError);
  if (!order) return apiError(404, "ORDER_NOT_FOUND", "Purchase order unavailable.");
  if (order.status !== "approved" && order.status !== "partially_received") return apiError(409, "ORDER_NOT_APPROVED", "Evidence can be uploaded after the order is approved.");
  const { data: store, error: storeError } = await db.from("inventory_stores").select("id,project_id,organization_id").eq("id", storeId).eq("organization_id", order.organization_id).maybeSingle();
  if (storeError) return mapDatabaseError(storeError);
  if (!store || (store.project_id && store.project_id !== order.project_id)) return apiError(400, "STORE_MISMATCH", "Choose a store for this project or a central store.");
  const { data: allowed, error: allowedError } = await db.rpc("can_operate_inventory_store", { _store_id: storeId });
  if (allowedError) return mapDatabaseError(allowedError);
  if (!allowed) return apiError(403, "FORBIDDEN", "You cannot receive stock into this store.");
  const hash = createHash("sha256").update(allBytes).digest("hex");
  const path = `${order.organization_id}/${order.project_id}/${order.id}/${idempotencyKey}/${hash}.${detected.ext}`;
  const { error: uploadError } = await db.storage.from("purchase-delivery-evidence").upload(path, allBytes, { contentType: detected.mime, upsert: false });
  if (uploadError) {
    const { data: existing } = await db.storage.from("purchase-delivery-evidence").createSignedUrl(path, 60);
    if (!existing?.signedUrl) return apiError(409, "UPLOAD_CONFLICT", "Evidence could not be stored. Check access and retry.");
  }
  return noStoreJson({ data: { path, mimeType: detected.mime, size: file.size } }, { status: 201 });
}
