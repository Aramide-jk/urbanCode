import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

const uuid = z.string().uuid();
const roles = z.enum(["super_admin", "project_manager", "site_manager", "site_engineer", "storekeeper", "architect", "structural_engineer", "quantity_surveyor", "procurement_officer", "accountant", "client", "consultant"]);
const responsibility = z.enum(["procurement", "accounting", "storekeeping", "site_reporting"]);
const actions = z.discriminatedUnion("action", [
  z.object({ action: z.literal("invite"), email: z.string().trim().email().max(320), role: roles, projectIds: z.array(uuid).max(100).default([]) }).strict(),
  z.object({ action: z.literal("revoke_invitation"), invitationId: uuid }).strict(),
  z.object({ action: z.literal("set_access"), membershipId: uuid, role: roles, status: z.enum(["active", "suspended"]), projectIds: z.array(uuid).max(100).default([]) }).strict(),
  z.object({ action: z.literal("set_project_responsibilities"), projectId: uuid, membershipId: uuid,
    responsibilities: z.array(responsibility).max(4), expectedResponsibilities: z.array(responsibility).max(4) }).strict(),
]);

export async function GET() {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  if (auth.context.membership.role !== "super_admin") return apiError(403, "FORBIDDEN", "Only a Super Admin can view team access.");
  const organizationId = auth.context.membership.organization_id;
  const [membersResult, invitationsResult] = await Promise.all([
    auth.context.supabase.from("organization_memberships")
      .select("id, user_id, role, status, created_at, joined_at").eq("organization_id", organizationId).order("created_at"),
    auth.context.supabase.from("team_invitations")
      .select("id, email, role, project_ids, created_at, expires_at, accepted_at, revoked_at")
      .eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(100),
  ]);
  if (membersResult.error) return mapDatabaseError(membersResult.error);
  if (invitationsResult.error) return mapDatabaseError(invitationsResult.error);
  const members = membersResult.data ?? [];
  const memberIds = members.map((member) => member.id);
  const userIds = members.map((member) => member.user_id);
  const [profilesResult, assignmentsResult, responsibilitiesResult] = await Promise.all([
    userIds.length ? auth.context.supabase.from("profiles").select("id, full_name, phone").in("id", userIds) : Promise.resolve({ data: [], error: null }),
    memberIds.length ? auth.context.supabase.from("project_members").select("project_id, membership_id, access_kind").in("membership_id", memberIds) : Promise.resolve({ data: [], error: null }),
    memberIds.length ? auth.context.supabase.from("project_member_responsibilities")
      .select("project_id, membership_id, responsibility").in("membership_id", memberIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (profilesResult.error) return mapDatabaseError(profilesResult.error);
  if (assignmentsResult.error) return mapDatabaseError(assignmentsResult.error);
  if (responsibilitiesResult.error) return mapDatabaseError(responsibilitiesResult.error);
  const profiles = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
  const data = members.map((member) => ({
    ...member,
    profile: profiles.get(member.user_id) ?? null,
    projects: (assignmentsResult.data ?? []).filter((assignment) => assignment.membership_id === member.id),
    responsibilities: (responsibilitiesResult.data ?? []).filter((assignment) => assignment.membership_id === member.id),
  }));
  return noStoreJson({ data: { members: data, invitations: invitationsResult.data ?? [] } });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  if (auth.context.membership.role !== "super_admin") return apiError(403, "FORBIDDEN", "Only a Super Admin can manage team access.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send a valid team action."); }
  const parsed = actions.safeParse(payload);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the role, email, and project assignments.");
  const action = parsed.data;
  if (action.action === "set_project_responsibilities") {
    const { data, error } = await auth.context.supabase.rpc("set_project_responsibilities", {
      _project_id: action.projectId, _membership_id: action.membershipId,
      _responsibilities: [...new Set(action.responsibilities)],
      _expected_responsibilities: [...new Set(action.expectedResponsibilities)],
    });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data });
  }
  if (action.action === "invite") {
    const { data, error } = await auth.context.supabase.rpc("issue_team_invitation", {
      _email: action.email, _role: action.role, _project_ids: [...new Set(action.projectIds)],
    });
    if (error) return mapDatabaseError(error);
    const link = new URL("/invite", request.url);
    link.searchParams.set("email", action.email.toLowerCase());
    link.hash = `token=${encodeURIComponent(data.token)}`;
    return noStoreJson({ data: { id: data.id, link: link.toString(), expiresAt: data.expires_at, delivery: "manual" } }, { status: 201 });
  }
  if (action.action === "revoke_invitation") {
    const { data, error } = await auth.context.supabase.rpc("revoke_team_invitation", { _invitation_id: action.invitationId });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: { id: data.id, revokedAt: data.revoked_at } });
  }
  const { data, error } = await auth.context.supabase.rpc("set_team_member_access", {
    _membership_id: action.membershipId, _role: action.role,
    _status: action.status, _project_ids: [...new Set(action.projectIds)],
  });
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data: { id: data.id, role: data.role, status: data.status } });
}
