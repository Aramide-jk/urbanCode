import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
const uuid = z.string().uuid();
const urgency = z.enum(["low", "normal", "high", "critical"]);
const status = z.enum(["open", "in_progress", "resolved", "closed"]);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), issueId: uuid, projectId: uuid, dailyReportId: uuid.nullable(),
    description: z.string().trim().min(5).max(2000), urgency, helpRequired: z.string().trim().max(1000) }).strict(),
  z.object({ action: z.literal("update"), issueId: uuid, status, assignedTo: uuid.nullable(),
    reason: z.string().trim().min(3).max(1000), idempotencyKey: uuid }).strict(),
  z.object({ action: z.literal("correct"), issueId: uuid, description: z.string().trim().min(5).max(2000),
    urgency, helpRequired: z.string().trim().max(1000), reason: z.string().trim().min(3).max(1000),
    idempotencyKey: uuid }).strict(),
  z.object({ action: z.literal("attach_photo"), issueId: uuid, photoId: uuid,
    storagePath: z.string().trim().min(50).max(400), contentType: z.enum(["image/jpeg", "image/png", "image/webp"]) }).strict(),
]);

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext(); if ("response" in auth) return auth.response;
  const { supabase, membership } = auth.context;
  if (["client", "consultant"].includes(membership.role)) return apiError(403, "FORBIDDEN", "Site issues are for assigned UrbanCode staff.");
  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId");
  if (!projectId || !uuid.safeParse(projectId).success) return apiError(400, "INVALID_PROJECT_ID", "Choose a valid project.");
  const pageValue = url.searchParams.get("page") ?? "0";
  if (!/^\d+$/.test(pageValue) || Number(pageValue) > 100000) return apiError(400, "INVALID_PAGE", "Choose a valid issue page.");
  const offset = Number(pageValue) * 100;
  const issues = await supabase.from("project_issues")
    .select("id,project_id,daily_report_id,description,urgency,help_required,status,reported_by,assigned_to,created_at,updated_at,resolved_at,closed_at")
    .eq("project_id", projectId).order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 99);
  if (issues.error) return mapDatabaseError(issues.error);
  const issueIds = (issues.data ?? []).map(issue => issue.id);
  let canManage = ["super_admin", "project_manager", "site_manager"].includes(membership.role);
  if (!canManage) {
    const access = await supabase.rpc("has_project_role", { _project_id: projectId, _roles: ["site_manager"] });
    if (access.error) return mapDatabaseError(access.error);
    canManage = Boolean(access.data);
  }
  const [photos, events, members] = await Promise.all([
    issueIds.length ? supabase.from("project_issue_photos").select("id,issue_id,storage_path,content_type,created_at")
      .in("issue_id", issueIds).order("created_at", { ascending: true }) : Promise.resolve({ data: [], error: null }),
    issueIds.length ? supabase.from("project_issue_events").select("id,issue_id,action,actor_membership_id,reason,before_data,after_data,created_at")
      .in("issue_id", issueIds).order("created_at", { ascending: true }) : Promise.resolve({ data: [], error: null }),
    canManage ? supabase.rpc("project_issue_assignable_members", { _project_id: projectId }) : Promise.resolve({ data: [], error: null }),
  ]);
  for (const result of [photos, events, members]) if (result.error) return mapDatabaseError(result.error);
  return noStoreJson({ data: { issues: issues.data ?? [], photos: photos.data ?? [], events: events.data ?? [],
    assignableMembers: members.data ?? [], hasMore: (issues.data?.length ?? 0) === 100 } });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext(); if ("response" in auth) return auth.response;
  const { supabase, membership } = auth.context;
  if (["client", "consultant"].includes(membership.role)) return apiError(403, "FORBIDDEN", "Site issues are for assigned UrbanCode staff.");
  let payload: unknown; try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send valid issue details."); }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the issue, project and action details.");
  const value = parsed.data;
  if ((value.action === "update" || value.action === "correct") &&
    !["super_admin", "project_manager", "site_manager"].includes(membership.role)) {
    const issue = await supabase.from("project_issues").select("project_id").eq("id", value.issueId).maybeSingle();
    if (issue.error) return mapDatabaseError(issue.error);
    if (!issue.data) return apiError(404, "ISSUE_NOT_FOUND", "This issue was not found on an accessible project.");
    const access = await supabase.rpc("has_project_role", { _project_id: issue.data.project_id, _roles: ["site_manager"] });
    if (access.error) return mapDatabaseError(access.error);
    if (!access.data) return apiError(403, "FORBIDDEN", "Only assigned project managers or site managers can update issues.");
  }
  const result = value.action === "create"
    ? await supabase.rpc("create_project_issue", { _issue_id: value.issueId, _project_id: value.projectId,
        _daily_report_id: value.dailyReportId, _description: value.description, _urgency: value.urgency,
        _help_required: value.helpRequired })
    : value.action === "update"
      ? await supabase.rpc("update_project_issue", { _issue_id: value.issueId, _status: value.status,
          _assigned_to: value.assignedTo, _reason: value.reason, _idempotency_key: value.idempotencyKey })
      : value.action === "correct"
        ? await supabase.rpc("correct_project_issue", { _issue_id: value.issueId, _description: value.description,
            _urgency: value.urgency, _help_required: value.helpRequired, _reason: value.reason,
            _idempotency_key: value.idempotencyKey })
        : await supabase.rpc("attach_project_issue_photo", { _issue_id: value.issueId, _photo_id: value.photoId,
            _storage_path: value.storagePath, _content_type: value.contentType });
  if (result.error) return mapDatabaseError(result.error);
  return noStoreJson({ data: result.data }, { status: value.action === "create" || value.action === "attach_photo" ? 201 : 200 });
}
