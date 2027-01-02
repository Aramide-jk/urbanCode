import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

const projectSchema = z.object({
  title: z.string().trim().min(2).max(120),
  project_type: z.enum(["architecture_only", "construction_only", "design_and_build", "urban_code_development"]),
  client_id: z.string().uuid().nullable().optional(),
  category: z.enum(["Residential", "Commercial", "Healthcare", "Estate", "Renovation", "Interiors"]),
  location: z.string().trim().min(2).max(180),
  year: z.coerce.number().int().min(1900).max(2200),
  services_delivered: z.string().trim().min(2).max(500),
  description: z.string().trim().max(5000).default(""),
  status: z.enum(["concept", "in_construction", "completed", "on_hold"]).default("in_construction"),
  budget_ngn: z.preprocess(
    (value) => value === "" || value === null ? undefined : value,
    z.coerce.number().finite().min(0).max(99999999999999.99).optional(),
  ),
  contract_ref: z.preprocess(
    (value) => value === "" || value === null ? undefined : value,
    z.string().trim().min(1).max(64).optional(),
  ),
  planned_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  target_completion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
}).strict();

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;

  const url = new URL(request.url);
  if (url.searchParams.get("view") === "role_projects") {
    const supportedRoles = new Set(["project_manager", "site_manager", "site_engineer", "storekeeper", "architect", "structural_engineer", "quantity_surveyor", "procurement_officer", "accountant"]);
    const requestedRoles = [...new Set((url.searchParams.get("roles") ?? "").split(",").filter(Boolean))];
    if (!requestedRoles.length || requestedRoles.some((role) => !supportedRoles.has(role)))
      return apiError(400, "INVALID_ROLES", "Choose supported project staff roles.");
    if (["client", "consultant"].includes(auth.context.membership.role))
      return apiError(403, "FORBIDDEN", "Project staff access is required.");
    const db = auth.context.supabase;
    const organizationId = auth.context.membership.organization_id;
    if (auth.context.membership.role === "super_admin") {
      const { data, error } = await db.from("projects")
        .select("id,title,location,category,services_delivered,status")
        .eq("organization_id", organizationId).is("archived_at", null).order("created_at", { ascending: false });
      if (error) return mapDatabaseError(error);
      return noStoreJson({ data: data ?? [] });
    }
    const [primaryAssignments, grants] = await Promise.all([
      requestedRoles.includes(auth.context.membership.role)
        ? db.from("project_members").select("project_id").eq("membership_id", auth.context.membership.id).eq("access_kind", "employee")
        : Promise.resolve({ data: [], error: null }),
      db.from("project_member_roles").select("project_id").eq("membership_id", auth.context.membership.id).in("role", requestedRoles),
    ]);
    if (primaryAssignments.error) return mapDatabaseError(primaryAssignments.error);
    if (grants.error && !["42P01", "PGRST205"].includes(grants.error.code)) return mapDatabaseError(grants.error);
    const ids = [...new Set([...(primaryAssignments.data ?? []), ...(grants.data ?? [])].map((row) => row.project_id))];
    if (!ids.length) return noStoreJson({ data: [] });
    const { data, error } = await db.from("projects")
      .select("id,title,location,category,services_delivered,status")
      .eq("organization_id", organizationId).is("archived_at", null).in("id", ids).order("created_at", { ascending: false });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: data ?? [] });
  }

  if (url.searchParams.get("view") === "approval_count") {
    if (auth.context.membership.role !== "super_admin") {
      return apiError(403, "FORBIDDEN", "Only a Super Admin can view the approval count.");
    }
    const { data: projects, error: projectsError } = await auth.context.supabase.from("projects")
      .select("id").eq("organization_id", auth.context.membership.organization_id).is("archived_at", null);
    if (projectsError) return mapDatabaseError(projectsError);
    const projectIds = (projects ?? []).map((project) => project.id);
    if (!projectIds.length) return noStoreJson({ data: { count: 0 } });
    const { count, error } = await auth.context.supabase.from("daily_reports")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", auth.context.membership.organization_id)
      .in("project_id", projectIds)
      .or("status.eq.pending_review,and(status.eq.approved,client_visible.eq.false)");
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: { count: count ?? 0 } });
  }

  if (auth.context.membership.role === "client") {
    const { data, error } = await auth.context.supabase.rpc("client_project_summaries");
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: data ?? [] });
  }
  if (auth.context.membership.role === "consultant") {
    return noStoreJson({ data: [] });
  }
  if (["procurement_officer", "accountant"].includes(auth.context.membership.role)) {
    const { data, error } = await auth.context.supabase.rpc("assigned_operational_project_summaries", {
      _responsibility: auth.context.membership.role === "accountant" ? "accounting" : "procurement",
    });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: data ?? [] });
  }

  if (["super_admin", "project_manager"].includes(auth.context.membership.role)) {
    const { data, error } = await auth.context.supabase.rpc("management_project_rows", { _project_id: null });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: data ?? [] });
  }
  const { data, error } = await auth.context.supabase.from("projects")
    .select("id,organization_id,code,title,category,location,year,status,status_label,services_delivered,description,current_phase,completion_percentage,planned_start,target_completion,project_type,client_id,created_at,updated_at")
    .eq("organization_id", auth.context.membership.organization_id)
    .is("archived_at", null).order("created_at", { ascending: false });

  if (error) return mapDatabaseError(error);
  return noStoreJson({ data: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  if (!["super_admin", "project_manager"].includes(auth.context.membership.role)) {
    return apiError(403, "FORBIDDEN", "Only a Super Admin or Project Manager can create a project.");
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Send the project details as valid JSON.");
  }

  const parsed = projectSchema.safeParse(payload);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_ERROR", "Review the project title, category, location, year, services, status, and budget fields.");
  }

  const values = parsed.data;
  if (values.project_type === "urban_code_development" ? Boolean(values.client_id) : !values.client_id) {
    return apiError(400, "CLIENT_REQUIRED", "Client projects need a client record; UrbanCode-owned developments do not.");
  }
  if (values.planned_start && values.target_completion && values.target_completion < values.planned_start) {
    return apiError(400, "INVALID_DATES", "Target completion must be on or after the planned start.");
  }
  const insertData = {
    id: crypto.randomUUID(),
    organization_id: auth.context.membership.organization_id,
    created_by: auth.context.membership.id,
    title: values.title,
    project_type: values.project_type,
    client_id: values.client_id ?? null,
    category: values.category,
    location: values.location,
    year: values.year,
    services_delivered: values.services_delivered,
    description: values.description,
    status: values.status,
    budget_ngn: values.budget_ngn,
    planned_start: values.planned_start ?? null,
    target_completion: values.target_completion ?? null,
    ...(values.contract_ref ? { contract_ref: values.contract_ref } : {}),
  };

  const { data, error } = await auth.context.supabase
    .from("projects")
    .insert(insertData);

  if (error) return mapDatabaseError(error);
  const created = await auth.context.supabase.rpc("management_project_rows", { _project_id: insertData.id });
  if (created.error) return mapDatabaseError(created.error);
  return noStoreJson({ data: created.data?.[0] ?? { id: insertData.id } }, { status: 201 });
}
