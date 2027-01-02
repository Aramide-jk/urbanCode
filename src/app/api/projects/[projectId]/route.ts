import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
const uuid = z.string().uuid();
const requestLine = z.object({ materialId: uuid, requestedQuantity: z.number().finite().positive().max(999999999), notes: z.string().trim().max(1000).optional().default("") }).strict();
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("receipt"), idempotencyKey: uuid, materialId: uuid, quantity: z.number().finite().positive().max(999999999), reference: z.string().trim().max(120).optional().default(""), notes: z.string().trim().max(1000).optional().default("") }).strict(),
  z.object({ action: z.literal("consumption"), idempotencyKey: uuid, materialId: uuid, quantity: z.number().finite().positive().max(999999999), reference: z.string().trim().max(120).optional().default(""), notes: z.string().trim().max(1000).optional().default("") }).strict(),
  z.object({ action: z.literal("create_material"), name: z.string().trim().min(1).max(120), unit: z.string().trim().min(1).max(24), reorderLevel: z.number().finite().min(0).max(999999999).optional().default(0) }).strict(),
  z.object({ action: z.literal("save_material_request"), idempotencyKey: uuid, purpose: z.string().trim().max(2000).optional().default(""), neededBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), items: z.array(requestLine).max(100), submit: z.boolean().optional().default(false), expectedUpdatedAt: z.string().datetime({ offset: true }).nullable().optional() }).strict(),
  z.object({ action: z.literal("decide_material_request"), idempotencyKey: uuid, requestId: uuid, itemId: uuid, decision: z.enum(["approve", "reject"]), quantity: z.number().finite().positive().max(999999999), comments: z.string().trim().max(2000).optional().default("") }).strict(),
  z.object({ action: z.literal("fulfill_material_request"), idempotencyKey: uuid, requestId: uuid, itemId: uuid,
    storeId: uuid, recipientMembershipId: uuid, activity: z.string().trim().min(2).max(300),
    quantity: z.number().finite().positive().max(999999999), reference: z.string().trim().max(120).optional().default(""),
    notes: z.string().trim().max(1000).optional().default("") }).strict(),
  z.object({ action: z.literal("material_issue_event"), issueId: uuid, eventKind: z.enum(["consumed", "returned"]),
    idempotencyKey: uuid, quantity: z.number().finite().positive().max(999999999),
    reference: z.string().trim().max(120).optional().default(""), notes: z.string().trim().max(1000).optional().default("") }).strict(),
  z.object({ action: z.literal("create_document"), title: z.string().trim().min(1).max(200), documentType: z.enum(["architectural", "structural", "technical_specification", "other"]), fileName: z.string().trim().min(1).max(255), contentType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]), fileSize: z.number().int().positive().max(20971520), revisionNote: z.string().trim().max(2000).optional().default("") }).strict(),
  z.object({ action: z.literal("add_document_revision"), documentId: uuid, fileName: z.string().trim().min(1).max(255), contentType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]), fileSize: z.number().int().positive().max(20971520), revisionNote: z.string().trim().max(2000).optional().default("") }).strict(),
  z.object({ action: z.literal("submit_document_revision"), revisionId: uuid }).strict(),
  z.object({ action: z.literal("decide_document_revision"), revisionId: uuid, decision: z.enum(["approved", "changes_requested", "rejected"]), comments: z.string().trim().max(3000).optional().default(""), externalPartyName: z.string().trim().min(1).max(200).nullable().optional(), externalPartyKind: z.enum(["client", "consultant"]).nullable().optional(), evidenceRevisionId: uuid.nullable().optional() }).strict(),
  z.object({ action: z.literal("share_document_revision"), revisionId: uuid, visible: z.boolean() }).strict(),
]);
type Context = { params: Promise<{ projectId: string }> };

export async function GET(request: Request, { params }: Context) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const { projectId } = await params;
  if (!uuid.safeParse(projectId).success) return apiError(400, "INVALID_PROJECT_ID", "The project ID must be a UUID.");
  const view = new URL(request.url).searchParams.get("view");
  if (view === "documents") {
    const { data, error } = await auth.context.supabase.from("project_documents")
      .select("id, project_id, title, document_type, created_at, document_revisions(id, revision_number, revision_note, file_name, content_type, file_size, status, client_visible, shared_at, uploaded_at, reviewed_at, created_at, uploaded_by, document_approval_events!document_approval_events_revision_id_fkey(id, decision, decision_source, actor_membership_id, external_party_name, external_party_kind, evidence_revision_id, comments, decided_at))")
      .eq("project_id", projectId).order("created_at", { ascending: false });
    if (error) {
      console.error("Project documents query failed", { code: error.code, message: error.message });
      return mapDatabaseError(error);
    }
    if (auth.context.membership.role === "client") return noStoreJson({ data: (data ?? []).map((document) => ({
      id: document.id, project_id: document.project_id, title: document.title, document_type: document.document_type,
      document_revisions: document.document_revisions.map((revision) => ({
        id: revision.id, revision_number: revision.revision_number, revision_note: revision.revision_note,
        file_name: revision.file_name, content_type: revision.content_type, status: revision.status,
        client_visible: revision.client_visible, shared_at: revision.shared_at, uploaded_at: revision.uploaded_at,
      })),
    })) });
    return noStoreJson({ data: data ?? [] });
  }
  if (view === "document_file") {
    const revisionId = new URL(request.url).searchParams.get("revisionId");
    if (!uuid.safeParse(revisionId).success) return apiError(400, "INVALID_REVISION_ID", "Choose a valid document revision.");
    const { data: revision, error } = await auth.context.supabase.from("document_revisions")
      .select("id, storage_path, document_id, project_documents!inner(project_id)")
      .eq("id", revisionId!).eq("project_documents.project_id", projectId).maybeSingle();
    if (error) return mapDatabaseError(error);
    if (!revision) return apiError(404, "REVISION_NOT_FOUND", "The revision is unavailable to this account.");
    const { data, error: storageError } = await auth.context.supabase.storage.from("project-documents").createSignedUrl(revision.storage_path, 60);
    if (storageError || !data?.signedUrl) return apiError(404, "DOCUMENT_UNAVAILABLE", "The document has not finished uploading or is unavailable.");
    return noStoreJson({ data: { revisionId: revision.id, url: data.signedUrl, expiresInSeconds: 60 } });
  }
  if (view === "inventory") {
    const [{ data: project, error: projectError }, { data: balances, error: balanceError }] = await Promise.all([
      auth.context.supabase.from("projects").select("organization_id").eq("id", projectId).maybeSingle(),
      auth.context.supabase.from("inventory_balances").select("material_id, quantity, updated_at").eq("project_id", projectId),
    ]);
    if (projectError) return mapDatabaseError(projectError);
    if (balanceError) return mapDatabaseError(balanceError);
    if (!project) return apiError(404, "PROJECT_NOT_FOUND", "The project was not found or is not available to this account.");
    const { data: materials, error: materialsError } = await auth.context.supabase.from("material_catalog")
      .select("id, name, unit, reorder_level, active").eq("organization_id", project.organization_id).eq("active", true).order("name");
    if (materialsError) return mapDatabaseError(materialsError);
    const balanceByMaterial = new Map((balances ?? []).map((balance) => [balance.material_id, balance]));
    const data = (materials ?? []).map((material) => {
      const balance = balanceByMaterial.get(material.id);
      const quantity = Number(balance?.quantity ?? 0);
      return { project_id: projectId, material_id: material.id, quantity, updated_at: balance?.updated_at ?? null, material_catalog: material, low_stock: quantity <= Number(material.reorder_level) };
    });
    return noStoreJson({ data, provisional: false });
  }
  if (view === "material_requests") {
    const { data, error } = await auth.context.supabase.from("material_requests")
      .select("*, material_request_items(*, material_catalog(id, name, unit))")
      .eq("project_id", projectId).order("created_at", { ascending: false });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: data ?? [] });
  }
  if (view === "material_issues") {
    const { data, error } = await auth.context.supabase.from("material_issues")
      .select("id, project_id, store_id, material_id, request_item_id, issued_by, recipient_membership_id, activity, quantity, consumed_quantity, returned_quantity, created_at")
      .eq("project_id", projectId).order("created_at", { ascending: false }).limit(200);
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: data ?? [] });
  }
  if (view === "materials") {
    const { data: project, error: projectError } = await auth.context.supabase.from("projects").select("organization_id").eq("id", projectId).maybeSingle();
    if (projectError) return mapDatabaseError(projectError);
    if (!project) return apiError(404, "PROJECT_NOT_FOUND", "The project was not found or is not available to this account.");
    const { data, error } = await auth.context.supabase.from("material_catalog").select("id, name, unit, reorder_level, active, created_at, updated_at").eq("organization_id", project.organization_id).order("name");
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: data ?? [] });
  }
  if (view === "movements") {
    const { data, error } = await auth.context.supabase.from("inventory_movements")
      .select("id, project_id, material_id, actor_membership_id, movement_type, quantity, reference, notes, material_request_item_id, daily_report_id, created_at, material_catalog!inner(name, unit)")
      .eq("project_id", projectId).order("created_at", { ascending: false }).limit(100);
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data: data ?? [] });
  }
  return apiError(400, "INVALID_VIEW", "Choose inventory or material_requests for this project resource.");
}

export async function POST(request: Request, { params }: Context) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const { projectId } = await params;
  if (!uuid.safeParse(projectId).success) return apiError(400, "INVALID_PROJECT_ID", "The project ID must be a UUID.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send a valid project operation."); }
  const parsed = actionSchema.safeParse(payload);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Review the submitted fields and try again.");
  const action = parsed.data;
  if (action.action === "create_document") {
    const { data, error } = await auth.context.supabase.rpc("create_project_document", {
      _project_id: projectId, _title: action.title, _document_type: action.documentType,
      _file_name: action.fileName, _content_type: action.contentType, _file_size: action.fileSize,
      _revision_note: action.revisionNote,
    });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data }, { status: 201 });
  }
  if (action.action === "add_document_revision" || action.action === "submit_document_revision" || action.action === "decide_document_revision" || action.action === "share_document_revision") {
    const documentId = action.action === "add_document_revision" ? action.documentId : undefined;
    const revisionId = action.action === "add_document_revision" ? undefined : action.revisionId;
    const { data: existing, error: lookupError } = action.action === "add_document_revision"
      ? await auth.context.supabase.from("project_documents").select("id").eq("id", documentId!).eq("project_id", projectId).maybeSingle()
      : await auth.context.supabase.from("document_revisions").select("id, project_documents!inner(project_id)").eq("id", revisionId!).eq("project_documents.project_id", projectId).maybeSingle();
    if (lookupError) return mapDatabaseError(lookupError);
    if (!existing) return apiError(404, "DOCUMENT_NOT_FOUND", "The document or revision was not found for this project.");
    if (action.action === "add_document_revision") {
      const { data, error } = await auth.context.supabase.rpc("add_document_revision", {
        _document_id: action.documentId, _file_name: action.fileName, _content_type: action.contentType,
        _file_size: action.fileSize, _revision_note: action.revisionNote,
      });
      if (error) return mapDatabaseError(error);
      return noStoreJson({ data }, { status: 201 });
    }
    if (action.action === "submit_document_revision") {
      const { data, error } = await auth.context.supabase.rpc("submit_document_revision", { _revision_id: action.revisionId });
      if (error) return mapDatabaseError(error);
      return noStoreJson({ data });
    }
    if (action.action === "share_document_revision") {
      const { data, error } = await auth.context.supabase.rpc("set_document_client_visibility", {
        _revision_id: action.revisionId, _visible: action.visible,
      });
      if (error) return mapDatabaseError(error);
      return noStoreJson({ data });
    }
    const { data, error } = await auth.context.supabase.rpc("decide_document_revision", {
      _revision_id: action.revisionId, _decision: action.decision, _comments: action.comments,
      _external_party_name: action.externalPartyName ?? null, _external_party_kind: action.externalPartyKind ?? null,
      _evidence_revision_id: action.evidenceRevisionId ?? null,
    });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data });
  }
  if (action.action === "create_material") {
    const { data: project, error: projectError } = await auth.context.supabase.from("projects").select("organization_id").eq("id", projectId).maybeSingle();
    if (projectError) return mapDatabaseError(projectError);
    if (!project) return apiError(404, "PROJECT_NOT_FOUND", "The project was not found or is not available to this account.");
    const { data, error } = await auth.context.supabase.from("material_catalog").insert({
      organization_id: project.organization_id, created_by: auth.context.membership.id,
      name: action.name, unit: action.unit, reorder_level: action.reorderLevel ?? 0,
    }).select("id, name, unit, reorder_level, active, created_at, updated_at").single();
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data }, { status: 201 });
  }
  if (action.action === "decide_material_request" || action.action === "fulfill_material_request") {
    const { data: requestRow, error: requestError } = await auth.context.supabase.from("material_requests").select("id").eq("id", action.requestId).eq("project_id", projectId).maybeSingle();
    if (requestError) return mapDatabaseError(requestError);
    if (!requestRow) return apiError(404, "MATERIAL_REQUEST_NOT_FOUND", "The request was not found for this project.");
  }
  if (action.action === "material_issue_event") {
    const { data: issue, error: issueError } = await auth.context.supabase.from("material_issues")
      .select("id").eq("id", action.issueId).eq("project_id", projectId).maybeSingle();
    if (issueError) return mapDatabaseError(issueError);
    if (!issue) return apiError(404, "MATERIAL_ISSUE_NOT_FOUND", "The material issue was not found for this project.");
    const { data, error } = await auth.context.supabase.rpc("record_material_issue_event", {
      _issue_id: action.issueId, _event_kind: action.eventKind, _quantity: action.quantity,
      _idempotency_key: action.idempotencyKey, _reference: action.reference, _notes: action.notes,
    });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data });
  }
  if (action.action === "receipt") {
    const { data, error } = await auth.context.supabase.rpc("record_inventory_receipt", {
      _project_id: projectId, _material_id: action.materialId, _quantity: action.quantity, _idempotency_key: action.idempotencyKey, _reference: action.reference, _notes: action.notes,
    });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data }, { status: 201 });
  }
  if (action.action === "consumption") {
    const { data, error } = await auth.context.supabase.rpc("record_inventory_consumption", {
      _project_id: projectId, _material_id: action.materialId, _quantity: action.quantity, _idempotency_key: action.idempotencyKey, _reference: action.reference, _notes: action.notes,
    });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data }, { status: 201 });
  }
  if (action.action === "save_material_request") {
    if (action.neededBy) {
      const date = new Date(`${action.neededBy}T00:00:00.000Z`);
      if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== action.neededBy) return apiError(400, "VALIDATION_ERROR", "The needed-by date must be a valid calendar date.");
    }
    const { data, error } = await auth.context.supabase.rpc("save_material_request", {
      _project_id: projectId, _idempotency_key: action.idempotencyKey, _purpose: action.purpose,
      _needed_by: action.neededBy ?? null,
      _items: action.items.map((item) => ({ material_id: item.materialId, requested_quantity: item.requestedQuantity, notes: item.notes })),
      _submit: action.submit ?? false, _expected_updated_at: action.expectedUpdatedAt ?? null,
    });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data }, { status: action.submit ? 202 : 200 });
  }
  if (action.action === "decide_material_request") {
    const { data, error } = await auth.context.supabase.rpc("decide_material_request_item", {
      _request_id: action.requestId, _item_id: action.itemId, _decision: action.decision,
      _quantity: action.quantity, _idempotency_key: action.idempotencyKey, _comments: action.comments,
    });
    if (error) return mapDatabaseError(error);
    return noStoreJson({ data });
  }
  const { data, error } = await auth.context.supabase.rpc("issue_material_request_item", {
    _request_id: action.requestId, _item_id: action.itemId, _store_id: action.storeId,
    _recipient_membership_id: action.recipientMembershipId, _activity: action.activity,
    _quantity: action.quantity, _idempotency_key: action.idempotencyKey, _reference: action.reference, _notes: action.notes,
  });
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data });
}

export async function PUT(request: Request, { params }: Context) {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth.response;
  const { projectId } = await params;
  if (!uuid.safeParse(projectId).success) return apiError(400, "INVALID_PROJECT_ID", "The project ID must be a UUID.");
  const revisionId = new URL(request.url).searchParams.get("revisionId");
  if (!uuid.safeParse(revisionId).success) return apiError(400, "INVALID_REVISION_ID", "Choose a valid document revision.");
  let form: FormData;
  try { form = await request.formData(); } catch { return apiError(400, "INVALID_UPLOAD", "Send a document file as multipart form data."); }
  const file = form.get("file");
  if (!(file instanceof File)) return apiError(400, "FILE_REQUIRED", "Choose a document file.");
  if (!(["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type)) || file.size < 1 || file.size > 20971520) {
    return apiError(400, "INVALID_FILE", "Choose a PDF or image under 20 MB.");
  }
  const { data: revision, error } = await auth.context.supabase.from("document_revisions")
    .select("id, storage_path, file_name, content_type, file_size, status, uploaded_by, project_documents!inner(project_id)")
    .eq("id", revisionId!).eq("project_documents.project_id", projectId).maybeSingle();
  if (error) return mapDatabaseError(error);
  if (!revision) return apiError(404, "REVISION_NOT_FOUND", "The revision was not found for this project.");
  if (revision.status !== "upload_pending") return apiError(409, "REVISION_CLOSED", "This revision can no longer accept an upload.");
  if (revision.uploaded_by !== auth.context.membership.id) return apiError(403, "FORBIDDEN", "Only the revision creator can upload its file.");
  if (file.name !== revision.file_name || file.type !== revision.content_type || file.size !== revision.file_size) {
    return apiError(400, "FILE_MISMATCH", "The file must match the name, type, and size registered for this revision.");
  }
  const { error: uploadError } = await auth.context.supabase.storage.from("project-documents")
    .upload(revision.storage_path, file, { contentType: file.type, upsert: false });
  if (uploadError) {
    const { data: existing } = await auth.context.supabase.storage.from("project-documents").createSignedUrl(revision.storage_path, 60);
    if (existing?.signedUrl) return apiError(409, "FILE_ALREADY_UPLOADED", "A file is already attached to this revision. Review it before submitting.");
    return apiError(409, "UPLOAD_FAILED", "The document could not be uploaded. Retry with the same revision.");
  }
  return noStoreJson({ data: { revisionId: revision.id, uploaded: true } });
}
