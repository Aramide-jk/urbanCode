import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
});

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  if (!["super_admin", "project_manager"].includes(auth.context.membership.role))
    return apiError(403, "FORBIDDEN", "Only project leadership can view the daily operations summary.");
  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId");
  const reportDate = url.searchParams.get("date");
  if (projectId === null && reportDate === null) {
    let assignedIds: string[] | null = null;
    if (auth.context.membership.role === "project_manager") {
      const assignments = await auth.context.supabase.from("project_members")
        .select("project_id").eq("membership_id", auth.context.membership.id).eq("access_kind", "employee");
      if (assignments.error) return mapDatabaseError(assignments.error);
      assignedIds = (assignments.data ?? []).map(item => item.project_id);
      if (!assignedIds.length) return noStoreJson({ data: { projects: [] } });
    }
    let query = auth.context.supabase.from("projects").select("id,title,location,status")
      .eq("organization_id", auth.context.membership.organization_id).is("archived_at", null)
      .order("title");
    if (assignedIds) query = query.in("id", assignedIds);
    const { data, error } = await query;
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: { projects: data ?? [] } });
  }
  if (!uuid.safeParse(projectId).success || !date.safeParse(reportDate).success)
    return apiError(400, "INVALID_FILTER", "Choose a valid project and calendar date.");
  const { data, error } = await auth.context.supabase.rpc("project_daily_operations_summary", {
    _project_id: projectId!, _report_date: reportDate!,
  });
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data });
}
