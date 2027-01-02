import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}, "Expected a valid ISO calendar date");
const workforceSchema = z.array(z.object({
  tradeName: z.string().trim().min(1).max(80),
  activityDescription: z.string().trim().max(240).optional().default(""),
  headcount: z.number().int().min(0).max(2147483647),
}).strict()).max(100).superRefine((workforce, ctx) => {
  const names = new Set<string>();
  workforce.forEach((entry, index) => {
    const key = entry.tradeName.toLocaleLowerCase();
    if (names.has(key)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [index, "tradeName"], message: "Trade names must be unique." });
    }
    names.add(key);
  });
});

const draftSchema = z.object({
  idempotencyKey: uuidSchema,
  reportDate: isoDateSchema,
  activities: z.string().trim().min(1).max(10000),
  challenges: z.string().trim().max(5000).optional().default(""),
  safetyObservations: z.string().trim().max(5000).optional().default(""),
  weather: z.string().trim().max(120).optional().default(""),
  temperatureC: z.number().finite().min(-20).max(60).nullable().optional(),
  reportedPhase: z.string().trim().max(180).nullable().optional(),
  reportedProgressPercentage: z.number().finite().min(0).max(100).nullable().optional(),
  workforce: workforceSchema.optional().default([]),
  correctionOf: uuidSchema.nullable().optional(),
  expectedUpdatedAt: z.string().datetime({ offset: true }).nullable().optional(),
}).strict();

type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;

  const { projectId } = await params;
  const parsedId = uuidSchema.safeParse(projectId);
  if (!parsedId.success) return apiError(400, "INVALID_PROJECT_ID", "The project ID must be a valid UUID.");

  if (auth.context.membership.role === "client") {
    const { data, error } = await auth.context.supabase.rpc("client_project_updates", { _project_id: parsedId.data });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: data ?? [] });
  }
  if (auth.context.membership.role === "consultant") return noStoreJson({ data: [] });

  const searchParams = new URL(_request.url).searchParams;
  const reportId = searchParams.get("reportId");
  if (reportId) {
    const validId = uuidSchema.safeParse(reportId);
    if (!validId.success) return apiError(400, "INVALID_REPORT_ID", "The report ID must be a valid UUID.");
    const { data, error } = await auth.context.supabase
      .from("daily_reports")
      .select("*, daily_report_workforce(*), daily_report_photos(*), daily_report_materials(*, material_catalog(name, unit))")
      .eq("project_id", parsedId.data)
      .eq("id", validId.data)
      .maybeSingle();
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data });
  }

  const reportDate = searchParams.get("reportDate");
  const mineOnly = searchParams.get("view") === "mine";
  if (reportDate) {
    const validDate = isoDateSchema.safeParse(reportDate);
    if (!validDate.success) return apiError(400, "INVALID_REPORT_DATE", "Choose a valid report date.");
    const { data, error } = await auth.context.supabase
      .from("daily_reports")
      .select("*, daily_report_workforce(*), daily_report_photos(*), daily_report_materials(*, material_catalog(name, unit))")
      .eq("project_id", parsedId.data)
      .eq("author_membership_id", auth.context.membership.id)
      .eq("report_date", validDate.data)
      .is("correction_of", null)
      .maybeSingle();
    if (error) return mapDatabaseError(error);
    if (!data) return noStoreJson({ data: null });
    const { data: review, error: reviewError } = await auth.context.supabase
      .from("report_approvals")
      .select("decision, comments, created_at")
      .eq("report_id", data.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (reviewError) return mapDatabaseError(reviewError);
    return noStoreJson({ data: { ...data, latest_review: review ?? null } });
  }

  let query = auth.context.supabase
    .from("daily_reports")
    .select("*, daily_report_workforce(*), daily_report_photos(*), daily_report_materials(*, material_catalog(name, unit))")
    .eq("project_id", parsedId.data)
    .order("report_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (mineOnly) query = query.eq("author_membership_id", auth.context.membership.id);
  const { data, error } = await query;

  if (error) return mapDatabaseError(error);
  return noStoreJson({ data: data ?? [] });
}

export async function POST(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;

  const { projectId } = await params;
  const parsedId = uuidSchema.safeParse(projectId);
  if (!parsedId.success) return apiError(400, "INVALID_PROJECT_ID", "The project ID must be a valid UUID.");

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Send the daily report as valid JSON.");
  }

  const parsed = draftSchema.safeParse(payload);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_ERROR", "Review the report date, activities, weather, progress, and workforce fields.");
  }
  const report = parsed.data;

  // The RPC handles retries and conflicts under a database lock. An identical
  // retry may omit the version; changed content requires expectedUpdatedAt.

  const { data, error } = await auth.context.supabase.rpc("save_daily_report_draft", {
    _project_id: parsedId.data,
    _report_date: report.reportDate,
    _idempotency_key: report.idempotencyKey,
    _activities: report.activities,
    _challenges: report.challenges,
    _safety_observations: report.safetyObservations,
    _weather: report.weather,
    _temperature_c: report.temperatureC ?? null,
    _reported_phase: report.reportedPhase ?? null,
    _reported_progress_percentage: report.reportedProgressPercentage ?? null,
    _workforce: report.workforce.map((entry) => ({
      trade_name: entry.tradeName,
      activity_description: entry.activityDescription,
      headcount: entry.headcount,
    })),
    _correction_of: report.correctionOf ?? null,
    _expected_updated_at: report.expectedUpdatedAt ?? null,
  });

  if (error) return mapDatabaseError(error);
  return noStoreJson({
    data: {
      ...data,
      daily_report_workforce: report.workforce.map((entry) => ({
        trade_name: entry.tradeName,
        activity_description: entry.activityDescription,
        headcount: entry.headcount,
      })),
    },
  });
}
