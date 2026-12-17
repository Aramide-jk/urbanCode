import { redirect } from "next/navigation";
import { WorkspaceShell } from "@/layouts";
import { getAuthenticatedContext } from "@/lib/auth/server";
import { AccountingConnected } from "@/libs/OpsWrapper/AccountingConnected";

export const metadata = { title: "Accounting · UrbanCode" };

export default async function AccountingPage() {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) redirect("/login");
  const { data: profile } = await auth.context.supabase.from("profiles").select("full_name")
    .eq("id", auth.context.user.id).maybeSingle();
  const { data: visibleProjects } = ["super_admin", "project_manager"].includes(auth.context.membership.role)
    ? await auth.context.supabase.from("projects").select("id,title,location").is("archived_at", null).order("title")
    : await auth.context.supabase.rpc("assigned_operational_project_summaries", { _responsibility: "accounting" });
  const { data: managerAssignments } = auth.context.membership.role === "project_manager"
    ? await auth.context.supabase.from("project_members").select("project_id")
      .eq("membership_id", auth.context.membership.id).eq("access_kind", "employee")
    : { data: [] };
  const managerProjectIds = new Set((managerAssignments ?? []).map(item => item.project_id));
  const listedProjects = (visibleProjects ?? []) as { id: string; title: string; location: string }[];
  const projects = auth.context.membership.role === "project_manager"
    ? listedProjects.filter(project => managerProjectIds.has(project.id)) : listedProjects;
  return <WorkspaceShell roleTitle={auth.context.membership.role.replaceAll("_", " ")} userName={profile?.full_name || auth.context.user.email || "Team member"}
    links={[{ label: "Accounting", href: "/ops/accounting" }]}
    badgeLabel="Management" headerTitle="Accounting" headerSubtitle="Project expenses, invoices and payments in NGN.">
    <AccountingConnected projects={projects}
      role={auth.context.membership.role} membershipId={auth.context.membership.id} />
  </WorkspaceShell>;
}
