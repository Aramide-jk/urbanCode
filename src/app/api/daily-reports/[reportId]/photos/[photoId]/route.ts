import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ reportId: string; photoId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const parsed = z.object({ reportId: z.string().uuid(), photoId: z.string().uuid() }).safeParse(await params);
  if (!parsed.success) return apiError(400, "INVALID_PHOTO_ID", "Choose a valid report photograph.");
  const { data: photo, error } = await auth.context.supabase.from("daily_report_photos")
    .select("id, report_id, storage_path, file_name")
    .eq("id", parsed.data.photoId).eq("report_id", parsed.data.reportId).maybeSingle();
  if (error) return mapDatabaseError(error);
  if (!photo || photo.storage_path !== `${photo.report_id}/${photo.id}`) {
    return apiError(404, "PHOTO_NOT_FOUND", "This photograph is unavailable or you do not have access to it.");
  }
  const { data, error: storageError } = await auth.context.supabase.storage
    .from("site-photos").createSignedUrl(photo.storage_path, 60);
  if (storageError || !data?.signedUrl) return apiError(404, "PHOTO_UNAVAILABLE", "The photograph has not finished uploading or is unavailable.");
  return noStoreJson({ data: { id: photo.id, fileName: photo.file_name, url: data.signedUrl, expiresInSeconds: 60 } });
}

export async function POST(request: Request, { params }: Context) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const parsed = z.object({ reportId: z.string().uuid(), photoId: z.string().uuid() }).safeParse(await params);
  if (!parsed.success) return apiError(400, "INVALID_PHOTO_ID", "Choose a valid report photograph.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send a valid photo review decision."); }
  const decision = z.object({ decision: z.enum(["approved", "internal_only"]) }).strict().safeParse(payload);
  if (!decision.success) return apiError(400, "VALIDATION_ERROR", "Choose client-visible or internal-only for this photo.");
  const { data: photo, error: photoError } = await auth.context.supabase.from("daily_report_photos")
    .select("id").eq("id", parsed.data.photoId).eq("report_id", parsed.data.reportId).maybeSingle();
  if (photoError) return mapDatabaseError(photoError);
  if (!photo) return apiError(404, "PHOTO_NOT_FOUND", "The photograph was not found for this report.");
  const { data, error } = await auth.context.supabase.rpc("review_daily_report_photo", {
    _photo_id: parsed.data.photoId, _decision: decision.data.decision,
  });
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data });
}
