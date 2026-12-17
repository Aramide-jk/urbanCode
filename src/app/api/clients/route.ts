import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

const fields = z.object({
  clientType: z.enum(["individual", "company", "government", "investor"]),
  name: z.string().trim().min(2).max(200),
  email: z.string().trim().email().max(320).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  contactPerson: z.string().trim().max(200).nullable().optional(),
  address: z.string().trim().max(500).default(""),
  notes: z.string().trim().max(3000).default(""),
});
const createSchema = fields.strict();
const editSchema = fields.partial().extend({
  id: z.string().uuid(), expectedUpdatedAt: z.string().datetime({ offset: true }),
  archived: z.boolean().optional(),
}).strict();

function managerRole(role: string) { return role === "super_admin" || role === "project_manager"; }

export async function GET() {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  if (!managerRole(auth.context.membership.role)) return apiError(403, "FORBIDDEN", "Only project leadership can view client records.");
  const { data, error } = await auth.context.supabase.from("clients")
    .select("id, client_type, name, email, phone, contact_person, address, notes, created_at, updated_at, archived_at, projects(id, title, project_type, status)")
    .eq("organization_id", auth.context.membership.organization_id).order("name");
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  if (!managerRole(auth.context.membership.role)) return apiError(403, "FORBIDDEN", "Only project leadership can register clients.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send valid client details."); }
  const parsed = createSchema.safeParse(payload);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the client name, type, and contact details.");
  const client = parsed.data;
  const { data, error } = await auth.context.supabase.from("clients").insert({
    organization_id: auth.context.membership.organization_id, created_by: auth.context.membership.id,
    client_type: client.clientType, name: client.name, email: client.email?.toLowerCase() || null,
    phone: client.phone || null, contact_person: client.contactPerson || null,
    address: client.address, notes: client.notes,
  }).select("id, client_type, name, email, phone, contact_person, address, notes, created_at, updated_at, archived_at").single();
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  if (!managerRole(auth.context.membership.role)) return apiError(403, "FORBIDDEN", "Only project leadership can edit clients.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send a valid client correction."); }
  const parsed = editSchema.safeParse(payload);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the client correction and its current version.");
  const values = parsed.data;
  const changes: Record<string, unknown> = {};
  if (values.clientType !== undefined) changes.client_type = values.clientType;
  if (values.name !== undefined) changes.name = values.name;
  if (values.email !== undefined) changes.email = values.email?.toLowerCase() || null;
  if (values.phone !== undefined) changes.phone = values.phone || null;
  if (values.contactPerson !== undefined) changes.contact_person = values.contactPerson || null;
  if (values.address !== undefined) changes.address = values.address;
  if (values.notes !== undefined) changes.notes = values.notes;
  if (values.archived !== undefined) changes.archived_at = values.archived ? new Date().toISOString() : null;
  if (!Object.keys(changes).length) return apiError(400, "NO_CHANGES", "Add at least one client change.");
  const { data, error } = await auth.context.supabase.from("clients").update(changes)
    .eq("id", values.id).eq("organization_id", auth.context.membership.organization_id)
    .eq("updated_at", values.expectedUpdatedAt)
    .select("id, client_type, name, email, phone, contact_person, address, notes, created_at, updated_at, archived_at").maybeSingle();
  if (error) return mapDatabaseError(error);
  if (!data) return apiError(409, "CLIENT_CONFLICT", "This client changed or is unavailable. Reload before editing.");
  return noStoreJson({ data });
}
