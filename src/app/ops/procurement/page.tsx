import { redirect } from "next/navigation";
import { WorkspaceShell } from "@/layouts";
import { getAuthenticatedContext } from "@/lib/auth/server";
import { ProcurementConnected } from "@/libs/OpsWrapper/ProcurementConnected";

export const metadata = { title: "Procurement · UrbanCode" };

export default async function ProcurementPage() {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) redirect("/login");
  const { data: profile } = await auth.context.supabase.from("profiles").select("full_name")
    .eq("id", auth.context.user.id).maybeSingle();
  const { data: responsibilities } = await auth.context.supabase.from("project_member_responsibilities")
    .select("project_id,responsibility").eq("membership_id", auth.context.membership.id)
    .in("responsibility", ["procurement", "storekeeping"]);
  const leadership = ["super_admin", "project_manager"].includes(auth.context.membership.role);
  const [directProjects, procurementProjects, storekeepingProjects] = await Promise.all([
    leadership ? auth.context.supabase.from("projects").select("id,title,location").is("archived_at", null).order("title") : Promise.resolve({ data: [] }),
    leadership ? Promise.resolve({ data: [] }) : auth.context.supabase.rpc("assigned_operational_project_summaries", { _responsibility: "procurement" }),
    leadership ? Promise.resolve({ data: [] }) : auth.context.supabase.rpc("assigned_operational_project_summaries", { _responsibility: "storekeeping" }),
  ]);
  const { data: managerAssignments } = auth.context.membership.role === "project_manager"
    ? await auth.context.supabase.from("project_members").select("project_id")
      .eq("membership_id", auth.context.membership.id).eq("access_kind", "employee")
    : { data: [] };
  const managerProjectIds = new Set((managerAssignments ?? []).map(item => item.project_id));
  const byId = new Map<string, { id: string; title: string; location: string }>();
  for (const project of [...(directProjects.data ?? []), ...(procurementProjects.data ?? []), ...(storekeepingProjects.data ?? [])] as { id: string; title: string; location: string }[]) {
    if (auth.context.membership.role !== "project_manager" || managerProjectIds.has(project.id)) byId.set(project.id, project);
  }
  const projects = [...byId.values()].sort((a, b) => a.title.localeCompare(b.title));
  return <WorkspaceShell roleTitle={auth.context.membership.role.replaceAll("_", " ")} userName={profile?.full_name || auth.context.user.email || "Team member"}
    links={[{ label: "Procurement", href: "/ops/procurement" }]}
    badgeLabel="Operations" headerTitle="Procurement" headerSubtitle="Supplier orders, approvals and confirmed deliveries.">
    <ProcurementConnected projects={(projects ?? []) as { id: string; title: string; location: string }[]}
      role={auth.context.membership.role} membershipId={auth.context.membership.id}
      procurementProjectIds={(responsibilities ?? []).filter(item => item.responsibility === "procurement").map(item => item.project_id)}
      storekeepingProjectIds={(responsibilities ?? []).filter(item => item.responsibility === "storekeeping").map(item => item.project_id)} />
  </WorkspaceShell>;
}
