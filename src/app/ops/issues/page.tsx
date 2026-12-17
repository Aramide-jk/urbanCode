import { redirect } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth/server";
import { WorkspaceShell } from "@/layouts";
import IssuesConnected from "@/libs/OpsWrapper/IssuesConnected";

export const metadata = { title: "Site Issues · UrbanCode" };

export default async function IssuesPage({ searchParams }: { searchParams: Promise<{ projectId?: string; reportId?: string }> }) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) redirect("/login");
  const { supabase, membership, user } = auth.context;
  const allowedRoles = ["super_admin", "project_manager", "site_manager", "site_engineer"];
  if (!allowedRoles.includes(membership.role)) redirect(membership.role === "client" ? "/client/dashboard" : "/ops/site-diary");
  const [profile, projectRows, assignments] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    supabase.from("projects").select("id,title,location").eq("organization_id", membership.organization_id).is("archived_at", null).order("title"),
    membership.role === "super_admin" ? Promise.resolve({ data: [], error: null })
      : supabase.from("project_members").select("project_id").eq("membership_id", membership.id).eq("access_kind", "employee"),
  ]);
  const assignedIds = new Set((assignments.data ?? []).map(item => item.project_id));
  const projects = (projectRows.data ?? []).filter(project => membership.role === "super_admin" || assignedIds.has(project.id));
  const params = await searchParams;
  const links = [{ label: "Site Issues", href: "/ops/issues" }, { label: "Daily Site Diary", href: "/ops/site-diary" }];
  if (["super_admin", "project_manager"].includes(membership.role)) links.push({ label: "Projects", href: "/admin/projects" });
  return <WorkspaceShell roleTitle={membership.role.replaceAll("_", " ")} userName={profile.data?.full_name || user.email || "Team member"}
    links={links}
    badgeLabel="Site Operations" headerTitle="Site Issues" headerSubtitle="Report delays and technical concerns, then track ownership and resolution.">
    <IssuesConnected projects={projects} role={membership.role} membershipId={membership.id} initialProjectId={params.projectId ?? ""} initialReportId={params.reportId ?? ""} />
  </WorkspaceShell>;
}
