import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ projectId: string }> };
const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();
const plan = z.object({
  action: z.literal("save"), milestoneId: uuid.nullable(),
  title: z.string().trim().min(2).max(160), description: z.string().trim().max(3000),
  plannedStart: date, plannedCompletion: date,
  expectedUpdatedAt: z.string().datetime({ offset: true }).nullable(),
}).strict();
const complete = z.object({
  action: z.literal("complete"), milestoneId: uuid, evidenceReportId: uuid,
  expectedUpdatedAt: z.string().datetime({ offset: true }),
}).strict();
const actionSchema = z.discriminatedUnion("action", [plan, complete]);

export async function GET(_request: Request, { params }: Context) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const { projectId } = await params;
  if (!uuid.safeParse(projectId).success) return apiError(400, "INVALID_PROJECT_ID", "Choose a valid project.");
  const { data, error } = await auth.context.supabase.from("project_milestones")
    .select("id,project_id,title,description,sequence,status,planned_start,planned_completion,completed_at,evidence_report_id,created_at,updated_at")
    .eq("project_id", projectId).order("sequence");
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data: data ?? [] });
}

export async function POST(request: Request, { params }: Context) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const { projectId } = await params;
  if (!uuid.safeParse(projectId).success) return apiError(400, "INVALID_PROJECT_ID", "Choose a valid project.");
  if (!["super_admin", "project_manager"].includes(auth.context.membership.role))
    return apiError(403, "FORBIDDEN", "Only project leadership can manage milestones.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send valid milestone details."); }
  const parsed = actionSchema.safeParse(payload);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the milestone details and current version.");
  const action = parsed.data;
  if (action.action === "save") {
    if (action.milestoneId === null && action.expectedUpdatedAt !== null)
      return apiError(400, "VALIDATION_ERROR", "New milestones cannot include a previous version.");
    if (action.milestoneId !== null && action.expectedUpdatedAt === null)
      return apiError(400, "VALIDATION_ERROR", "Reload the milestone before editing it.");
    if (action.plannedStart && action.plannedCompletion && action.plannedCompletion < action.plannedStart)
      return apiError(400, "INVALID_DATES", "Planned completion must follow the start date.");
    const { data, error } = await auth.context.supabase.rpc("save_project_milestone", {
      _project_id: projectId, _milestone_id: action.milestoneId,
      _title: action.title, _description: action.description,
      _planned_start: action.plannedStart, _planned_completion: action.plannedCompletion,
      _expected_updated_at: action.expectedUpdatedAt,
    });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data }, { status: action.milestoneId ? 200 : 201 });
  }
  const { data, error } = await auth.context.supabase.rpc("complete_project_milestone", {
    _project_id: projectId, _milestone_id: action.milestoneId,
    _evidence_report_id: action.evidenceReportId, _expected_updated_at: action.expectedUpdatedAt,
  });
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data });
}
