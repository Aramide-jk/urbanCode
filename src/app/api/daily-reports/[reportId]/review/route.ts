import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const reviewSchema = z.object({
  decision: z.enum(["approved", "rejected", "correction_requested"]),
  comments: z.string().trim().max(3000).optional().default(""),
}).strict();
type RouteContext = { params: Promise<{ reportId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;

  const { reportId } = await params;
  const parsedId = uuidSchema.safeParse(reportId);
  if (!parsedId.success) return apiError(400, "INVALID_REPORT_ID", "The report ID must be a valid UUID.");

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Send the review decision as valid JSON.");
  }
  const parsed = reviewSchema.safeParse(payload);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_ERROR", "Choose an approval decision and provide a valid comment.");
  }

  const { data, error } = await auth.context.supabase.rpc("decide_daily_report", {
    _report_id: parsedId.data,
    _decision: parsed.data.decision,
    _comments: parsed.data.comments,
  });
  if (error) return mapDatabaseError(error);

  return noStoreJson({ data });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const parsedId = uuidSchema.safeParse((await params).reportId);
  if (!parsedId.success) return apiError(400, "INVALID_REPORT_ID", "The report ID must be a valid UUID.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send a valid visibility decision."); }
  const parsed = z.object({ visible: z.boolean() }).strict().safeParse(payload);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Choose whether clients may see this verified report.");
  const { data, error } = await auth.context.supabase.rpc("set_report_client_visibility", {
    _report_id: parsedId.data, _visible: parsed.data.visible,
  });
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data });
}
