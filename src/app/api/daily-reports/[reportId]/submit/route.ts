import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
type RouteContext = { params: Promise<{ reportId: string }> };

export async function POST(_request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;

  const { reportId } = await params;
  const parsedId = uuidSchema.safeParse(reportId);
  if (!parsedId.success) return apiError(400, "INVALID_REPORT_ID", "The report ID must be a valid UUID.");

  const { data, error } = await auth.context.supabase.rpc("submit_daily_report", {
    _report_id: parsedId.data,
  });
  if (error) return mapDatabaseError(error);

  return noStoreJson({ data });
}
