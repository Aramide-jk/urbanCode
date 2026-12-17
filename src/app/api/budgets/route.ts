import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

const uuid = z.string().uuid();
const amount = z.number().finite().min(0).max(99999999999999.99)
  .refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("propose"), projectId: uuid, proposedBudgetNgn: amount,
    reason: z.string().trim().min(10).max(1000), idempotencyKey: uuid }).strict(),
  z.object({ action: z.literal("decide"), changeId: uuid, decision: z.enum(["approve", "reject"]),
    reason: z.string().trim().min(3).max(1000), idempotencyKey: uuid }).strict(),
]);

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const { supabase, membership } = auth.context;
  if (!["super_admin", "project_manager"].includes(membership.role))
    return apiError(403, "FORBIDDEN", "Only project leadership can view budgets.");
  const projectId = new URL(request.url).searchParams.get("projectId");
  if (projectId && !uuid.safeParse(projectId).success)
    return apiError(400, "INVALID_PROJECT_ID", "Choose a valid project.");
  const pageValue = new URL(request.url).searchParams.get("page") ?? "0";
  if (!/^\d+$/.test(pageValue) || Number(pageValue) > 100000)
    return apiError(400, "INVALID_PAGE", "Choose a valid budget history page.");
  const offset = Number(pageValue) * 100;
  const [summaries, changes, pending] = await Promise.all([
    supabase.rpc("project_financial_summaries", { _project_id: projectId || null }),
    projectId ? (() => {
      let query = supabase.from("project_budget_changes").select("id,project_id,previous_budget_ngn,proposed_budget_ngn,reason,status,decision_reason,proposed_by,decided_by,created_at,decided_at")
        .eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 99);
      if (projectId) query = query.eq("project_id", projectId);
      return query;
    })() : Promise.resolve({ data: [], error: null }),
    projectId ? supabase.from("project_budget_changes").select("id,project_id,previous_budget_ngn,proposed_budget_ngn,reason,status,decision_reason,proposed_by,decided_by,created_at,decided_at")
      .eq("organization_id", membership.organization_id).eq("project_id", projectId).eq("status", "pending").limit(1)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (summaries.error) return mapDatabaseError(summaries.error);
  if (changes.error) return mapDatabaseError(changes.error);
  if (pending.error) return mapDatabaseError(pending.error);
  const changeRows = [...(pending.data ?? []), ...(changes.data ?? [])];
  return noStoreJson({ data: { summaries: summaries.data ?? [], changes: changeRows.filter((row, index) => changeRows.findIndex(candidate => candidate.id === row.id) === index), hasMoreChanges: (changes.data?.length ?? 0) === 100 } });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const { supabase, membership } = auth.context;
  if (!["super_admin", "project_manager"].includes(membership.role))
    return apiError(403, "FORBIDDEN", "Only project leadership can change budgets.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send valid budget details."); }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the budget, reason and project details.");
  const value = parsed.data;
  if (value.action === "decide" && membership.role !== "super_admin")
    return apiError(403, "FORBIDDEN", "Only a Super Admin can approve budget changes.");
  const result = value.action === "propose"
    ? await supabase.rpc("propose_project_budget", { _project_id: value.projectId,
        _proposed_budget_ngn: value.proposedBudgetNgn, _reason: value.reason,
        _idempotency_key: value.idempotencyKey })
    : await supabase.rpc("decide_project_budget", { _change_id: value.changeId,
        _decision: value.decision, _reason: value.reason,
        _idempotency_key: value.idempotencyKey });
  if (result.error) return mapDatabaseError(result.error);
  return noStoreJson({ data: result.data }, { status: value.action === "propose" ? 201 : 200 });
}
