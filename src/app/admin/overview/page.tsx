import { redirect } from "next/navigation";
import { AdminOverview } from "@/libs";
import { getAuthenticatedContext } from "@/lib/auth/server";
import { getRoleHome } from "@/lib/auth/roles";
import type { ExecutiveOverview } from "@/libs/AdminWrapper/OverviewRedesign";

export const metadata = { title: "CEO Executive Command · UrbanCode" };
export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) redirect("/login");
  if (auth.context.membership.role !== "super_admin")
    redirect(getRoleHome(auth.context.membership.role) || "/login");
  const [overview, profile] = await Promise.all([
    auth.context.supabase.rpc("executive_operations_overview"),
    auth.context.supabase.from("profiles").select("full_name").eq("id", auth.context.user.id).maybeSingle(),
  ]);
  return <AdminOverview data={overview.error ? null : overview.data as ExecutiveOverview}
    userName={profile.data?.full_name || auth.context.user.email || "UrbanCode Admin"}
    loadError={overview.error ? "The executive overview is unavailable. Refresh the page or check the Supabase setup." : null} />;
}
