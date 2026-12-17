import { createHash } from "node:crypto";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BYTES = 8 * 1024 * 1024;

function imageType(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return { mime: "image/png", ext: "png" };
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x50) return { mime: "image/webp", ext: "webp" };
  return null;
}

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext(); if ("response" in auth) return auth.response;
  if (["client", "consultant"].includes(auth.context.membership.role)) return apiError(403, "FORBIDDEN", "Issue photographs are for assigned UrbanCode staff.");
  const photoId = new URL(request.url).searchParams.get("photoId");
  if (!photoId || !UUID.test(photoId)) return apiError(400, "INVALID_PHOTO_ID", "Choose a valid issue photograph.");
  const { data: photo, error } = await auth.context.supabase.from("project_issue_photos")
    .select("id,storage_path").eq("id", photoId).maybeSingle();
  if (error) return mapDatabaseError(error);
  if (!photo) return apiError(404, "PHOTO_NOT_FOUND", "This issue photograph is unavailable.");
  const { data, error: signedError } = await auth.context.supabase.storage.from("issue-evidence").createSignedUrl(photo.storage_path, 60);
  if (signedError || !data?.signedUrl) return apiError(404, "PHOTO_UNAVAILABLE", "This issue photograph is unavailable right now.");
  return new Response(null, { status: 302, headers: { Location: data.signedUrl, "Cache-Control": "no-store, max-age=0", Vary: "Cookie" } });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext(); if ("response" in auth) return auth.response;
  if (["client", "consultant"].includes(auth.context.membership.role)) return apiError(403, "FORBIDDEN", "Issue photographs are for assigned UrbanCode staff.");
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data;")) return apiError(415, "MULTIPART_REQUIRED", "Send a photograph using multipart/form-data.");
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_BYTES + 65536) return apiError(413, "FILE_TOO_LARGE", "Photographs must be 8 MB or less.");
  let form: FormData; try { form = await request.formData(); } catch { return apiError(400, "INVALID_MULTIPART", "The photograph could not be read."); }
  const keys = Array.from(form.keys());
  if (keys.length !== 4 || !["projectId", "issueId", "photoId", "file"].every(key => keys.includes(key)))
    return apiError(400, "INVALID_FIELDS", "Provide the project, issue and photograph.");
  const [projectId, issueId, photoId, file] = [form.get("projectId"), form.get("issueId"), form.get("photoId"), form.get("file")];
  if (typeof projectId !== "string" || !UUID.test(projectId) || typeof issueId !== "string" || !UUID.test(issueId) || typeof photoId !== "string" || !UUID.test(photoId) || !(file instanceof File))
    return apiError(400, "INVALID_FIELDS", "Choose a valid project, issue and photograph.");
  if (file.size < 1 || file.size > MAX_BYTES) return apiError(413, "FILE_SIZE", "Photographs must be between 1 byte and 8 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = imageType(bytes);
  if (!detected || (file.type && file.type.toLowerCase() !== detected.mime)) return apiError(400, "FILE_TYPE", "Upload a valid JPEG, PNG or WebP photograph.");
  const db = auth.context.supabase;
  const { data: issue, error: issueError } = await db.from("project_issues").select("id,project_id,status")
    .eq("id", issueId).eq("project_id", projectId).maybeSingle();
  if (issueError) return mapDatabaseError(issueError);
  if (!issue) return apiError(404, "ISSUE_NOT_FOUND", "This issue is unavailable.");
  if (!["open", "in_progress"].includes(issue.status)) return apiError(409, "ISSUE_FINALIZED", "Photographs can be added only while the issue is open or in progress.");
  const hash = createHash("sha256").update(bytes).digest("hex");
  const path = `${auth.context.membership.organization_id}/${projectId}/${issueId}/${photoId}/${hash}.${detected.ext}`;
  const { data: existing, error: existingError } = await db.from("project_issue_photos").select("id,storage_path").eq("id", photoId).maybeSingle();
  if (existingError) return mapDatabaseError(existingError);
  if (existing) {
    if (existing.storage_path !== path) return apiError(409, "PHOTO_CONFLICT", "This photograph key was already used for different evidence.");
    return noStoreJson({ data: { id: existing.id, storagePath: path } });
  }
  const { error: uploadError } = await db.storage.from("issue-evidence").upload(path, bytes, { contentType: detected.mime, upsert: false });
  if (uploadError) {
    // A previous attempt may have uploaded the same deterministic object before
    // its metadata transaction completed. The attachment RPC verifies the object.
    const { data: attached, error: attachError } = await db.rpc("attach_project_issue_photo", {
      _issue_id: issueId, _photo_id: photoId, _storage_path: path, _content_type: detected.mime,
    });
    if (attachError || !attached) return apiError(409, "UPLOAD_CONFLICT", "The photograph could not be stored. Check the issue and retry.");
    return noStoreJson({ data: { id: photoId, storagePath: path } });
  }
  const { data: attached, error: attachError } = await db.rpc("attach_project_issue_photo", {
    _issue_id: issueId, _photo_id: photoId, _storage_path: path, _content_type: detected.mime,
  });
  if (attachError) return mapDatabaseError(attachError);
  return noStoreJson({ data: { id: attached.id, storagePath: path } }, { status: 201 });
}
