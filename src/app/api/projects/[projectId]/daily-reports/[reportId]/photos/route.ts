import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_PHOTO_BYTES + 64 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function createSitePhotoStorageClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(key.startsWith("sb_secret_") ? {
      global: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => {
          const headers = new Headers(init?.headers);
          headers.delete("Authorization");
          return fetch(input, { ...init, headers });
        },
      },
    } : {}),
  });
}

type RouteContext = { params: Promise<{ projectId: string; reportId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const { projectId, reportId } = await params;
  const photoId = new URL(request.url).searchParams.get("photoId");
  if (!UUID_PATTERN.test(projectId) || !UUID_PATTERN.test(reportId) || !photoId || !UUID_PATTERN.test(photoId)) {
    return apiError(400, "INVALID_ROUTE_ID", "Project, report, and photo IDs must be valid UUIDs.");
  }
  if (auth.context.membership.role === "client") {
    const { data: updates, error: updatesError } = await auth.context.supabase.rpc("client_project_updates", { _project_id: projectId });
    if (updatesError) return mapDatabaseError(updatesError);
    const shared = (updates as Array<{ id: string; photos: Array<{ id: string }> }> | null)?.find((item) => item.id === reportId);
    if (!shared?.photos.some((item) => item.id === photoId)) return apiError(404, "PHOTO_NOT_FOUND", "This photograph is unavailable.");
  } else {
    const { data: report, error: reportError } = await auth.context.supabase.from("daily_reports")
      .select("id").eq("id", reportId).eq("project_id", projectId).maybeSingle();
    if (reportError) return mapDatabaseError(reportError);
    if (!report) return apiError(404, "REPORT_NOT_FOUND", "This report is unavailable.");
  }
  const { data: photo, error: photoError } = await auth.context.supabase.from("daily_report_photos")
    .select("id, storage_path, file_name, visibility_status").eq("id", photoId).eq("report_id", reportId).maybeSingle();
  if (photoError) return mapDatabaseError(photoError);
  if (!photo || (auth.context.membership.role === "client" && photo.visibility_status !== "approved")) {
    return apiError(404, "PHOTO_NOT_FOUND", "This photograph is unavailable.");
  }
  const serviceStorage = createSitePhotoStorageClient();
  const storage = serviceStorage ?? auth.context.supabase;
  const { data, error } = await storage.storage.from("site-photos").createSignedUrl(photo.storage_path, 60);
  if (error || !data?.signedUrl) {
    console.error("Site photo signed URL failed", {
      code: error && "code" in error ? error.code : undefined,
      status: error && "statusCode" in error ? error.statusCode : undefined,
      message: error?.message ?? "Storage returned no signed URL",
      reportId,
      photoId,
      storagePath: photo.storage_path,
      usedServiceStorageClient: Boolean(serviceStorage),
    });
    return apiError(404, "PHOTO_UNAVAILABLE", "The photograph is unavailable right now.");
  }
  return noStoreJson({ data: { photoId: photo.id, fileName: photo.file_name, url: data.signedUrl, expiresInSeconds: 60 } });
}

function detectedImageType(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  return null;
}

function safeFileName(name: string) {
  const cleaned = name.replace(/[\\/\0-\x1f\x7f]/g, "_").trim().slice(0, 180);
  return cleaned || "site-photo";
}

async function objectExists(supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>, path: string) {
  const { data, error } = await supabase.storage.from("site-photos").createSignedUrl(path, 60);
  if (error || !data?.signedUrl) return false;
  try {
    const response = await fetch(data.signedUrl, { method: "HEAD", cache: "no-store" });
    return response.ok;
  } catch { return false; }
}

export async function POST(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;

  const { projectId, reportId } = await params;
  if (!UUID_PATTERN.test(projectId) || !UUID_PATTERN.test(reportId)) {
    return apiError(400, "INVALID_ROUTE_ID", "Project and report IDs must be valid UUIDs.");
  }

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("multipart/form-data;")) {
    return apiError(415, "MULTIPART_REQUIRED", "Send the photo and its stable photoId using multipart/form-data.");
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_BYTES) {
    return apiError(413, "PHOTO_TOO_LARGE", "Choose a photo no larger than 8 MB.");
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError(400, "INVALID_MULTIPART", "The photo upload could not be read. Choose the file again and retry.");
  }

  const formKeys = Array.from(formData.keys());
  if (formKeys.length !== 2 || !formKeys.includes("file") || !formKeys.includes("photoId")) {
    return apiError(400, "INVALID_MULTIPART_FIELDS", "The upload needs one file and one stable photoId.");
  }
  const submittedPhotoId = formData.get("photoId");
  if (typeof submittedPhotoId !== "string" || !UUID_PATTERN.test(submittedPhotoId)) {
    return apiError(400, "INVALID_PHOTO_ID", "The photoId must be a UUID saved with the local photo draft.");
  }
  const photoId = submittedPhotoId.toLowerCase();
  const uploadedValue = formData.get("file");
  if (!(uploadedValue instanceof File)) {
    return apiError(400, "PHOTO_REQUIRED", "Choose one image file to upload.");
  }
  if (uploadedValue.size < 1) return apiError(400, "EMPTY_PHOTO", "The selected photo is empty.");
  if (uploadedValue.size > MAX_PHOTO_BYTES) return apiError(413, "PHOTO_TOO_LARGE", "Choose a photo no larger than 8 MB.");

  const bytes = new Uint8Array(await uploadedValue.slice(0, 12).arrayBuffer());
  const actualType = detectedImageType(bytes);
  if (!actualType || !MIME_TYPES.has(actualType)) {
    return apiError(400, "UNSUPPORTED_PHOTO_TYPE", "Upload a valid JPEG, PNG, or WebP image.");
  }
  if (uploadedValue.type && uploadedValue.type.toLowerCase() !== actualType) {
    return apiError(400, "PHOTO_TYPE_MISMATCH", "The selected file type does not match its image contents.");
  }

  const supabase = auth.context.supabase;
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) return apiError(503, "AUTH_SERVICE_UNAVAILABLE", "UrbanCode could not verify your access right now. Please try again.");
  if (!sessionData.session || sessionData.session.user.id !== auth.context.user.id) {
    return apiError(401, "UNAUTHENTICATED", "Sign in again before uploading this photo.");
  }

  // Upload with the verified user's Supabase client. Storage policies and the
  // object trigger need auth.uid() to bind the object to its report author.
  // The service client is reserved for signed download URLs in GET.
  const storage = supabase;

  const { data: report, error: reportError } = await supabase
    .from("daily_reports")
    .select("id, project_id, author_membership_id, status")
    .eq("id", reportId)
    .eq("project_id", projectId)
    .eq("author_membership_id", auth.context.membership.id)
    .maybeSingle();

  if (reportError) return mapDatabaseError(reportError);
  if (!report) return apiError(404, "REPORT_NOT_FOUND", "The report was not found or is not yours to edit.");
  if (report.status !== "draft") return apiError(409, "REPORT_NOT_EDITABLE", "Photos can only be added to your saved draft report.");

  const storagePath = `${reportId}/${photoId}`;
  const metadata = {
    id: photoId,
    report_id: reportId,
    storage_path: storagePath,
    file_name: safeFileName(uploadedValue.name),
    content_type: actualType,
    byte_size: uploadedValue.size,
    visibility_status: "pending_review" as const,
    uploaded_by: auth.context.membership.id,
  };

  const photoColumns = "id, report_id, storage_path, file_name, content_type, byte_size, visibility_status, uploaded_by, captured_at, created_at";
  const { data: existing, error: lookupError } = await supabase.from("daily_report_photos")
    .select(photoColumns).eq("id", photoId).eq("report_id", reportId).maybeSingle();
  if (lookupError) return mapDatabaseError(lookupError);
  let photo = existing;
  let createdMetadata = false;
  if (!photo) {
    const { data: inserted, error: insertError } = await supabase.from("daily_report_photos")
      .insert(metadata).select(photoColumns).single();
    if (insertError?.code === "23505") {
      const { data: raced, error: raceError } = await supabase.from("daily_report_photos")
        .select(photoColumns).eq("id", photoId).eq("report_id", reportId).maybeSingle();
      if (raceError) return mapDatabaseError(raceError);
      photo = raced;
    } else if (insertError) return mapDatabaseError(insertError);
    else { photo = inserted; createdMetadata = true; }
  }
  if (!photo || photo.storage_path !== storagePath || photo.uploaded_by !== auth.context.membership.id ||
      photo.file_name !== metadata.file_name || photo.content_type !== actualType || Number(photo.byte_size) !== uploadedValue.size) {
    return apiError(409, "PHOTO_ID_CONFLICT", "This photoId belongs to a different file. Save this image with a new photoId.");
  }

  if (!createdMetadata) {
    if (await objectExists(storage, storagePath)) return noStoreJson({ data: photo });
  }

  const { error: uploadError } = await storage.storage
    .from("site-photos")
    .upload(storagePath, uploadedValue, {
      contentType: actualType,
      upsert: false,
    });

  if (uploadError) {
    console.error("Site photo Storage upload failed", {
      code: "code" in uploadError ? uploadError.code : uploadError.name,
      status: uploadError.status,
      message: uploadError.message,
      reportId,
      photoId,
      storagePath,
    });
    if ("code" in uploadError && uploadError.code === "AccessDenied") {
      if (createdMetadata) {
        const { error: cleanupError } = await supabase.from("daily_report_photos")
          .delete().eq("id", photoId).eq("report_id", reportId);
        if (cleanupError) return apiError(503, "PHOTO_UPLOAD_CLEANUP_PENDING", "The photo could not be uploaded. Its draft entry remains for a retry.");
      }
      if (uploadError.message.includes("A valid assigned draft photo is required")) {
        return apiError(503, "PHOTO_STORAGE_PATH_REJECTED", "Supabase Storage rejected this report/photo path. Your photo is safe on this device; check the live site-photo Storage guard and policies before retrying.");
      }
      return apiError(403, "PHOTO_UPLOAD_NOT_AUTHORIZED", "The photo is not authorized for this draft report. Confirm your project assignment and retry.");
    }
    if (await objectExists(storage, storagePath)) return noStoreJson({ data: photo });
    if (createdMetadata) {
      const { error: cleanupError } = await supabase.from("daily_report_photos")
        .delete().eq("id", photoId).eq("report_id", reportId);
      if (cleanupError) return apiError(503, "PHOTO_UPLOAD_CLEANUP_PENDING", "The photo could not be uploaded. Its draft entry remains for a retry.");
    }
    return apiError(503, "PHOTO_STORAGE_UNAVAILABLE", "The photo could not be uploaded to secure storage. Check your connection and retry.");
  }

  return noStoreJson({ data: photo }, { status: createdMetadata ? 201 : 200 });
}
