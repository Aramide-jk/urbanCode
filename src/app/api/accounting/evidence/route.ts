import { createHash } from "node:crypto";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BYTES = 10 * 1024 * 1024;

function fileType(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return { mime: "application/pdf", ext: "pdf" };
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return { mime: "image/png", ext: "png" };
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return { mime: "image/webp", ext: "webp" };
  return null;
}

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext(); if ("response" in auth) return auth.response;
  if (["client", "consultant"].includes(auth.context.membership.role)) return apiError(403, "FORBIDDEN", "Accounting evidence is for UrbanCode staff.");
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (path.length < 10 || path.length > 600 || !path.startsWith(`${auth.context.membership.organization_id}/`)) return apiError(400, "INVALID_EVIDENCE", "Choose valid accounting evidence.");
  const db = auth.context.supabase;
  const [{ data: invoice, error: invoiceError }, { data: payment, error: paymentError }] = await Promise.all([
    db.from("supplier_invoices").select("id").eq("evidence_path", path).maybeSingle(),
    db.from("supplier_invoice_payments").select("id").eq("evidence_path", path).maybeSingle(),
  ]);
  if (invoiceError) return mapDatabaseError(invoiceError);
  if (paymentError) return mapDatabaseError(paymentError);
  if (!invoice && !payment) return apiError(404, "EVIDENCE_NOT_FOUND", "This evidence is unavailable.");
  const { data, error } = await db.storage.from("accounting-evidence").createSignedUrl(path, 60);
  if (error || !data?.signedUrl) return apiError(404, "EVIDENCE_UNAVAILABLE", "This evidence is unavailable right now.");
  return new Response(null, { status: 302, headers: { Location: data.signedUrl, "Cache-Control": "no-store, max-age=0", Vary: "Cookie" } });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext(); if ("response" in auth) return auth.response;
  if (["client", "consultant"].includes(auth.context.membership.role)) return apiError(403, "FORBIDDEN", "Accounting evidence is for UrbanCode staff.");
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data;")) return apiError(415, "MULTIPART_REQUIRED", "Send a PDF or photo using multipart/form-data.");
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_BYTES + 65536) return apiError(413, "FILE_TOO_LARGE", "Evidence must be 10 MB or less.");
  let form: FormData; try { form = await request.formData(); } catch { return apiError(400, "INVALID_MULTIPART", "The evidence upload could not be read."); }
  const keys = Array.from(form.keys());
  if (keys.length !== 5 || !["kind", "projectId", "invoiceId", "idempotencyKey", "file"].every(key => keys.includes(key))) return apiError(400, "INVALID_FIELDS", "Provide the evidence file and its invoice details.");
  const [kind, projectId, invoiceId, idempotencyKey, file] = [form.get("kind"), form.get("projectId"), form.get("invoiceId"), form.get("idempotencyKey"), form.get("file")];
  if ((kind !== "invoice" && kind !== "payment") || typeof projectId !== "string" || !UUID.test(projectId) || typeof invoiceId !== "string" || !UUID.test(invoiceId) || typeof idempotencyKey !== "string" || !UUID.test(idempotencyKey) || !(file instanceof File)) return apiError(400, "INVALID_FIELDS", "Choose an invoice, project, retry key and evidence file.");
  if (kind === "invoice" && invoiceId !== idempotencyKey) return apiError(400, "INVALID_INVOICE_KEY", "Use the same stable key for the invoice and its evidence.");
  if (file.size < 1 || file.size > MAX_BYTES) return apiError(413, "FILE_SIZE", "Evidence must be between 1 byte and 10 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = fileType(bytes);
  if (!detected || (file.type && file.type.toLowerCase() !== detected.mime)) return apiError(400, "FILE_TYPE", "Upload a valid PDF, JPEG, PNG or WebP file.");
  const db = auth.context.supabase;
  if (kind === "payment") {
    const { data: invoice, error } = await db.from("supplier_invoices").select("id,project_id,organization_id,status")
      .eq("id", invoiceId).eq("project_id", projectId).eq("organization_id", auth.context.membership.organization_id).maybeSingle();
    if (error) return mapDatabaseError(error);
    if (!invoice) return apiError(404, "INVOICE_NOT_FOUND", "Invoice unavailable.");
    if (invoice.status !== "approved") return apiError(409, "INVOICE_NOT_APPROVED", "Payments require an approved invoice.");
  }
  const hash = createHash("sha256").update(bytes).digest("hex");
  const segment = kind === "invoice" ? "invoice" : idempotencyKey;
  const path = `${auth.context.membership.organization_id}/${projectId}/${invoiceId}/${segment}/${hash}.${detected.ext}`;
  const { error: uploadError } = await db.storage.from("accounting-evidence").upload(path, bytes, { contentType: detected.mime, upsert: false });
  if (uploadError) {
    const { data: existing } = await db.storage.from("accounting-evidence").createSignedUrl(path, 60);
    if (!existing?.signedUrl) return apiError(409, "UPLOAD_CONFLICT", "Evidence could not be stored. Check your access and retry.");
  }
  return noStoreJson({ data: { path, mimeType: detected.mime, size: file.size } }, { status: 201 });
}
