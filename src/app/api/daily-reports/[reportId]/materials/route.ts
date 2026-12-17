import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ reportId: string }> };
const uuid = z.string().uuid();
const schema = z.object({
  expectedRevision: z.number().int().min(0).nullable(),
  materials: z.array(z.object({
    materialId: uuid,
    issueId: uuid.nullable().optional(),
    quantity: z.number().finite().positive().max(999999999).refine((value) => value === Number(value.toFixed(3))),
    notes: z.string().trim().max(1000).optional().default(""),
  }).strict()).max(100),
}).strict();

export async function GET(_request: Request, { params }: Context) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const reportId = (await params).reportId;
  if (!uuid.safeParse(reportId).success) return apiError(400, "INVALID_REPORT_ID", "Choose a valid daily report.");
  const { data: report, error: reportError } = await auth.context.supabase.from("daily_reports")
    .select("id, materials_revision").eq("id", reportId).maybeSingle();
  if (reportError) return mapDatabaseError(reportError);
  if (!report) return apiError(404, "REPORT_NOT_FOUND", "The daily report is unavailable to this account.");
  const { data, error } = await auth.context.supabase.from("daily_report_materials")
    .select("id, material_id, quantity, notes, material_issue_id, reconciled_movement_id, reconciled_issue_event_id")
    .eq("report_id", reportId).order("material_id");
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data: { revision: report.materials_revision, materials: data ?? [] } });
}

export async function POST(request: Request, { params }: Context) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const reportId = (await params).reportId;
  if (!uuid.safeParse(reportId).success) return apiError(400, "INVALID_REPORT_ID", "Choose a valid daily report.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send valid material entries."); }
  const parsed = schema.safeParse(payload);
  if (!parsed.success || new Set(parsed.data.materials.map((item) => item.materialId)).size !== parsed.data.materials.length) {
    return apiError(400, "VALIDATION_ERROR", "Review material names, quantities and duplicate entries.");
  }
  const { data, error } = await auth.context.supabase.rpc("save_daily_report_materials", {
    _report_id: reportId,
    _materials: parsed.data.materials.map((item) => ({ material_id: item.materialId, issue_id: item.issueId ?? null,
      quantity: item.quantity, notes: item.notes })),
    _expected_revision: parsed.data.expectedRevision,
  });
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data });
}
