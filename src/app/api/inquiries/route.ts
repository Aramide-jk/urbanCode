import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

const uuid = z.string().uuid();
const status = z.enum(["new", "contacted", "consultation_scheduled", "under_review", "proposal_preparation", "proposal_submitted", "accepted", "declined"]);
const fields = z.object({
  clientId: uuid,
  proposedName: z.string().trim().min(2).max(200),
  projectType: z.enum(["architecture_only", "construction_only", "design_and_build"]),
  category: z.enum(["Residential", "Commercial", "Healthcare", "Estate", "Renovation", "Interiors"]).nullable().optional(),
  location: z.string().trim().max(180).default(""),
  description: z.string().trim().max(5000).default(""),
  requirements: z.string().trim().max(5000).default(""),
  estimatedBudgetNgn: z.number().finite().min(0).max(99999999999999.99).nullable().optional(),
  expectedTimeline: z.string().trim().max(400).default(""),
  assignedMembershipId: uuid.nullable().optional(),
  status: status.default("new"),
  acceptedProjectId: uuid.nullable().optional(),
});
const createSchema = fields.strict();
const publicSchema = z.object({
  kind: z.enum(["contact", "quotation", "consultation"]),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254).optional().or(z.literal("")),
  phone: z.string().trim().min(7).max(30),
  details: z.record(z.string(), z.string().max(2000)).refine(value => JSON.stringify(value).length <= 8000),
  website: z.string().optional(),
}).strict();
const editSchema = fields.partial().extend({ id: uuid, expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict();
function managerRole(role: string) { return role === "super_admin" || role === "project_manager"; }

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  if (!managerRole(auth.context.membership.role)) return apiError(403, "FORBIDDEN", "Only project leadership can view inquiries.");
  if (new URL(request.url).searchParams.get("source") === "public") {
    const { data, error } = await auth.context.supabase.from("public_enquiries")
      .select("id,kind,name,email,phone,details,created_at")
      .order("created_at", { ascending: false }).limit(100);
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: data ?? [] });
  }
  const { data, error } = await auth.context.supabase.from("project_inquiries")
    .select("*, clients(id, name, client_type)")
    .eq("organization_id", auth.context.membership.organization_id).order("created_at", { ascending: false });
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data: data ?? [] });
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 12000) return apiError(413, "TOO_LARGE", "The enquiry is too long.");
  let payload: unknown;
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error("Missing body");
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 12000) { await reader.cancel(); return apiError(413, "TOO_LARGE", "The enquiry is too long."); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return apiError(400, "INVALID_JSON", "Send a valid inquiry."); }
  if (typeof payload === "object" && payload !== null && "kind" in payload) {
    const parsedPublic = publicSchema.safeParse(payload);
    if (!parsedPublic.success) return apiError(400, "VALIDATION_ERROR", "Review your name, contact details, and message.");
    if (parsedPublic.data.website) return noStoreJson({ accepted: true });
    const config = getSupabaseConfig();
    if (!config) return apiError(503, "NOT_CONFIGURED", "Enquiries are temporarily unavailable. Please contact UrbanCode by phone or WhatsApp.");
    const value = parsedPublic.data;
    const supabase = createClient(config.url, config.publishableKey, { auth: { persistSession: false } });
    const { data: id, error } = await supabase.rpc("submit_public_enquiry", {
      _kind: value.kind, _name: value.name, _email: value.email || "",
      _phone: value.phone, _details: value.details,
    });
    if (error) {
      if (error.code === "P0001") return apiError(429, "RATE_LIMIT", "Please wait before sending another enquiry, or call UrbanCode.");
      return apiError(503, "SAVE_FAILED", "We could not save your enquiry. Please contact UrbanCode by phone or WhatsApp.");
    }
    let emailSent = false;
    const resendKey = process.env.RESEND_API_KEY;
    const from = process.env.ENQUIRY_FROM_EMAIL;
    const to = process.env.ENQUIRY_TO_EMAIL;
    if (resendKey && from && to) {
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from, to: [to], subject: `UrbanCode ${value.kind} enquiry`,
            text: [`Reference: ${id}`, `Type: ${value.kind}`, `Name: ${value.name}`, `Email: ${value.email || "Not supplied"}`, `Phone: ${value.phone}`, ...Object.entries(value.details).map(([key, text]) => `${key}: ${text}`)].join("\n"),
          }),
        });
        emailSent = response.ok;
      } catch { /* Enquiry remains saved. */ }
    }
    return noStoreJson({ accepted: true, reference: id, emailSent }, { status: 201 });
  }
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  if (!managerRole(auth.context.membership.role)) return apiError(403, "FORBIDDEN", "Only project leadership can register inquiries.");
  const parsed = createSchema.safeParse(payload);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the client, proposed project, type, and budget.");
  const value = parsed.data;
  const { data, error } = await auth.context.supabase.from("project_inquiries").insert({
    organization_id: auth.context.membership.organization_id, created_by: auth.context.membership.id,
    client_id: value.clientId, proposed_name: value.proposedName, project_type: value.projectType,
    category: value.category ?? null, location: value.location, description: value.description,
    requirements: value.requirements, estimated_budget_ngn: value.estimatedBudgetNgn ?? null,
    expected_timeline: value.expectedTimeline, assigned_membership_id: value.assignedMembershipId ?? null,
    status: value.status, accepted_project_id: value.acceptedProjectId ?? null,
  }).select("*").single();
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  if (!managerRole(auth.context.membership.role)) return apiError(403, "FORBIDDEN", "Only project leadership can edit inquiries.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send a valid inquiry correction."); }
  const parsed = editSchema.safeParse(payload);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the inquiry correction and its current version.");
  const value = parsed.data;
  const mapping = {
    clientId: "client_id", proposedName: "proposed_name", projectType: "project_type", category: "category",
    location: "location", description: "description", requirements: "requirements",
    estimatedBudgetNgn: "estimated_budget_ngn", expectedTimeline: "expected_timeline",
    assignedMembershipId: "assigned_membership_id", status: "status", acceptedProjectId: "accepted_project_id",
  } as const;
  const changes: Record<string, unknown> = {};
  for (const [input, column] of Object.entries(mapping)) {
    const present = value[input as keyof typeof mapping];
    if (present !== undefined) changes[column] = present;
  }
  if (!Object.keys(changes).length) return apiError(400, "NO_CHANGES", "Add at least one inquiry change.");
  const { data, error } = await auth.context.supabase.from("project_inquiries").update(changes)
    .eq("id", value.id).eq("organization_id", auth.context.membership.organization_id)
    .eq("updated_at", value.expectedUpdatedAt).select("*").maybeSingle();
  if (error) return mapDatabaseError(error);
  if (!data) return apiError(409, "INQUIRY_CONFLICT", "This inquiry changed or is unavailable. Reload before editing.");
  return noStoreJson({ data });
}
