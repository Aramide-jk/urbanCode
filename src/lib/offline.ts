export type OfflinePhoto = { id: string; name: string; type: string; size: number; blob: Blob; uploaded: boolean; capturedAt: string };
export type OfflineReportPayload = {
  activities: string;
  challenges: string;
  safetyObservations: string;
  weather: string;
  temperatureC: number | null;
  reportedPhase: string | null;
  reportedProgressPercentage: number | null;
  workforce: Array<{ tradeName: string; activityDescription: string; headcount: number }>;
  materials: Array<{ materialId: string; issueId?: string | null; quantity: number; notes: string }>;
};
export type OfflineReport = {
  localId: string;
  userId: string;
  projectId: string;
  reportDate: string;
  idempotencyKey: string;
  payload: OfflineReportPayload;
  photos: OfflinePhoto[];
  syncStatus: "local_draft" | "pending_sync" | "syncing" | "synced" | "conflict" | "failed";
  submitAfterSync: boolean;
  serverReportId: string | null;
  correctionOf?: string | null;
  serverUpdatedAt: string | null;
  serverMaterialsRevision?: number | null;
  serverPayload?: OfflineReportPayload | null;
  retryCount: number;
  nextRetryAt: number;
  lastError: string | null;
  updatedAt: string;
};
export type CachedProject = { id: string; title: string; location: string; status: string; current_phase?: string; completion_percentage?: number };
export type CachedMaterial = { id: string; name: string; unit: string; active: boolean };
export type CachedMaterialIssue = { id: string; project_id: string; material_id: string; recipient_membership_id: string | null;
  activity: string; quantity: number; consumed_quantity: number; returned_quantity: number; created_at: string };
export type MaterialRequestPayload = { purpose: string; neededBy: string | null; items: Array<{ materialId: string; requestedQuantity: number; notes: string }> };
export type OfflineMaterialRequest = {
  localId: string; userId: string; projectId: string; idempotencyKey: string;
  payload: MaterialRequestPayload; serverPayload?: MaterialRequestPayload | null;
  status: "local_draft" | "pending_sync" | "syncing" | "synced" | "conflict" | "failed" | "submitted";
  serverRequestId: string | null; serverUpdatedAt: string | null;
  retryCount: number; nextRetryAt: number; lastError: string | null; updatedAt: string;
};

const DB_NAME = "urbancode-offline-v1";
const DB_VERSION = 3;
const REPORTS = "site_reports";
const PROJECTS = "projects";
const MATERIAL_REQUESTS = "material_requests";
const MATERIALS = "materials";
const MATERIAL_ISSUES = "material_issues";

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("Offline storage is unavailable in this browser."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(REPORTS)) {
        const reports = db.createObjectStore(REPORTS, { keyPath: "localId" });
        reports.createIndex("by_user_project_date", ["userId", "projectId", "reportDate"], { unique: true });
        reports.createIndex("by_user_status", ["userId", "syncStatus"]);
      }
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: ["userId", "id"] });
      if (!db.objectStoreNames.contains(MATERIAL_REQUESTS)) {
        const requests = db.createObjectStore(MATERIAL_REQUESTS, { keyPath: "localId" });
        requests.createIndex("by_user_project", ["userId", "projectId"]);
      }
      if (!db.objectStoreNames.contains(MATERIALS)) db.createObjectStore(MATERIALS, { keyPath: ["userId", "projectId", "id"] });
      if (!db.objectStoreNames.contains(MATERIAL_ISSUES)) db.createObjectStore(MATERIAL_ISSUES, { keyPath: ["userId", "projectId", "id"] });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open offline storage."));
    request.onblocked = () => reject(new Error("Offline storage is busy in another UrbanCode tab. Close the other tab and retry."));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Offline storage request failed."));
  });
}

export async function countUnsyncedWork(userId: string): Promise<number> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([REPORTS, MATERIAL_REQUESTS], "readonly");
    const [reports, requests] = await Promise.all([
      requestResult(tx.objectStore(REPORTS).getAll()) as Promise<OfflineReport[]>,
      requestResult(tx.objectStore(MATERIAL_REQUESTS).getAll()) as Promise<OfflineMaterialRequest[]>,
    ]);
    return reports.filter((item) => item.userId === userId && item.syncStatus !== "synced").length
      + requests.filter((item) => item.userId === userId && !["synced", "submitted"].includes(item.status)).length;
  } finally { db.close(); }
}

export async function getOfflineReport(userId: string, projectId: string, reportDate: string) {
  const db = await openDatabase();
  try {
    const tx = db.transaction(REPORTS, "readonly");
    const result = await requestResult(tx.objectStore(REPORTS).index("by_user_project_date").get([userId, projectId, reportDate])) as OfflineReport | undefined;
    return result ?? null;
  } finally { db.close(); }
}

export async function saveOfflineReport(report: OfflineReport) {
  const db = await openDatabase();
  try {
    const tx = db.transaction(REPORTS, "readwrite");
    tx.objectStore(REPORTS).put(report);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save this offline report."));
      tx.onabort = () => reject(tx.error ?? new Error("Offline report save was interrupted."));
    });
  } finally { db.close(); }
}

export async function listPendingOfflineReports(userId: string) {
  const db = await openDatabase();
  try {
    const tx = db.transaction(REPORTS, "readonly");
    const index = tx.objectStore(REPORTS).index("by_user_status");
    const pendingRequest = requestResult(index.getAll(IDBKeyRange.only([userId, "pending_sync"]))) as Promise<OfflineReport[]>;
    const retryRequest = requestResult(index.getAll(IDBKeyRange.only([userId, "failed"]))) as Promise<OfflineReport[]>;
    const interruptedRequest = requestResult(index.getAll(IDBKeyRange.only([userId, "syncing"]))) as Promise<OfflineReport[]>;
    const [rows, retryable, interrupted] = await Promise.all([pendingRequest, retryRequest, interruptedRequest]);
    return [...rows, ...retryable, ...interrupted].filter((row) => row.nextRetryAt <= Date.now()).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  } finally { db.close(); }
}

export async function cacheAssignedProjects(userId: string, projects: CachedProject[]) {
  const db = await openDatabase();
  try {
    const tx = db.transaction(PROJECTS, "readwrite");
    const store = tx.objectStore(PROJECTS);
    for (const project of projects) store.put({ ...project, userId, syncedAt: new Date().toISOString() });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function getCachedProjects(userId: string): Promise<CachedProject[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(PROJECTS, "readonly");
    const all = await requestResult(tx.objectStore(PROJECTS).getAll()) as Array<CachedProject & { userId: string }>;
    return all.filter((project) => project.userId === userId);
  } finally { db.close(); }
}

export async function cacheProjectMaterials(userId: string, projectId: string, materials: CachedMaterial[]) {
  const db = await openDatabase();
  try {
    const tx = db.transaction(MATERIALS, "readwrite");
    const store = tx.objectStore(MATERIALS);
    for (const material of materials) store.put({ ...material, userId, projectId });
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
  } finally { db.close(); }
}

export async function getCachedMaterials(userId: string, projectId: string): Promise<CachedMaterial[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(MATERIALS, "readonly");
    const rows = await requestResult(tx.objectStore(MATERIALS).getAll()) as Array<CachedMaterial & { userId: string; projectId: string }>;
    return rows.filter((row) => row.userId === userId && row.projectId === projectId && row.active);
  } finally { db.close(); }
}

export async function cacheProjectMaterialIssues(userId: string, projectId: string, issues: CachedMaterialIssue[]) {
  const existing = await getCachedMaterialIssues(userId, projectId);
  const db = await openDatabase();
  try {
    const tx = db.transaction(MATERIAL_ISSUES, "readwrite");
    const store = tx.objectStore(MATERIAL_ISSUES);
    for (const row of existing) store.delete([userId, projectId, row.id]);
    for (const issue of issues) store.put({ ...issue, userId, projectId });
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
  } finally { db.close(); }
}

export async function getCachedMaterialIssues(userId: string, projectId: string): Promise<CachedMaterialIssue[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(MATERIAL_ISSUES, "readonly");
    const rows = await requestResult(tx.objectStore(MATERIAL_ISSUES).getAll()) as Array<CachedMaterialIssue & { userId: string; projectId: string }>;
    return rows.filter(row => row.userId === userId && row.projectId === projectId);
  } finally { db.close(); }
}

export async function saveOfflineMaterialRequest(record: OfflineMaterialRequest) {
  const db = await openDatabase();
  try {
    const tx = db.transaction(MATERIAL_REQUESTS, "readwrite");
    tx.objectStore(MATERIAL_REQUESTS).put(record);
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
  } finally { db.close(); }
}

export async function listOfflineMaterialRequests(userId: string, projectId: string): Promise<OfflineMaterialRequest[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(MATERIAL_REQUESTS, "readonly");
    return await requestResult(tx.objectStore(MATERIAL_REQUESTS).index("by_user_project").getAll(IDBKeyRange.only([userId, projectId]))) as OfflineMaterialRequest[];
  } finally { db.close(); }
}

type SyncResult = { synced: number; pending: number; conflicts: number; failed: number };
const activeSyncs = new Map<string, Promise<SyncResult>>();

async function sendJson(url: string, payload: unknown) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), cache: "no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error?.message || "Could not synchronize this report.") as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return result.data;
}

export function syncPendingOfflineReports(userId: string): Promise<SyncResult> {
  const active = activeSyncs.get(userId);
  if (active) return active;
  const running = runPendingSync(userId).finally(() => activeSyncs.delete(userId));
  activeSyncs.set(userId, running);
  return running;
}

async function runPendingSync(userId: string): Promise<SyncResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return { synced: 0, pending: 0, conflicts: 0, failed: 0 };
  const pending = await listPendingOfflineReports(userId);
  const result: SyncResult = { synced: 0, pending: 0, conflicts: 0, failed: 0 };
  for (const report of pending) {
    const current: OfflineReport = { ...report, syncStatus: "syncing", lastError: null, nextRetryAt: Date.now() + 60_000 };
    await saveOfflineReport(current);
    try {
      const { materials = [], ...draftPayload } = report.payload;
      const saved = current.serverReportId && current.serverUpdatedAt && current.serverPayload && JSON.stringify(current.serverPayload) === JSON.stringify(current.payload)
        ? { id: current.serverReportId, updated_at: current.serverUpdatedAt }
        : await sendJson(`/api/projects/${report.projectId}/daily-reports`, {
          idempotencyKey: report.idempotencyKey,
          reportDate: report.reportDate,
          ...draftPayload,
          correctionOf: report.correctionOf ?? null,
          expectedUpdatedAt: report.serverUpdatedAt,
        }) as { id: string; updated_at: string };
      current.serverReportId = saved.id;
      current.serverUpdatedAt = saved.updated_at;
      // Do not report a successful sync (or submit the report) until the server
      // confirms the fields and workforce that were kept in the device draft.
      const reportCheckResponse = await fetch(`/api/projects/${report.projectId}/daily-reports?reportId=${encodeURIComponent(saved.id)}`, { cache: "no-store" });
      const reportCheckResult = await reportCheckResponse.json().catch(() => ({}));
      const persisted = reportCheckResult.data;
      if (!reportCheckResponse.ok || !persisted || persisted.id !== saved.id) {
        throw new Error(reportCheckResult.error?.message || "The server did not return the saved report for verification. Your device copy is retained.");
      }
      const expected = report.payload;
      const sortWorkforce = (entries: Array<{ trade_name: string; activity_description: string; headcount: number }>) => entries.sort((a, b) =>
        a.trade_name.toLocaleLowerCase().localeCompare(b.trade_name.toLocaleLowerCase()) || a.trade_name.localeCompare(b.trade_name));
      const expectedWorkforce = sortWorkforce(expected.workforce.map((entry) => ({
        trade_name: entry.tradeName.trim(), activity_description: entry.activityDescription || "", headcount: entry.headcount,
      })));
      const savedWorkforce = sortWorkforce(((persisted.daily_report_workforce || []) as Array<{ trade_name: string; activity_description: string; headcount: number }>).map((entry) => ({
        trade_name: entry.trade_name, activity_description: entry.activity_description || "", headcount: Number(entry.headcount),
      })));
      const fieldsMatch = persisted.activities === expected.activities
        && (persisted.challenges || "") === (expected.challenges || "")
        && (persisted.safety_observations || "") === (expected.safetyObservations || "")
        && (persisted.weather || "") === (expected.weather || "")
        && (persisted.temperature_c == null ? null : Number(persisted.temperature_c)) === (expected.temperatureC ?? null)
        && (persisted.reported_phase || null) === (expected.reportedPhase || null)
        && (persisted.reported_progress_percentage == null ? null : Number(persisted.reported_progress_percentage)) === (expected.reportedProgressPercentage ?? null)
        && JSON.stringify(savedWorkforce) === JSON.stringify(expectedWorkforce);
      if (!fieldsMatch) {
        throw new Error("The server copy does not match the report details on this device. The report was kept here and was not submitted; retry synchronization or ask an administrator to investigate.");
      }
      const materialResult = current.serverMaterialsRevision != null && current.serverPayload && JSON.stringify(current.serverPayload) === JSON.stringify(report.payload)
        ? { revision: current.serverMaterialsRevision }
        : await sendJson(`/api/daily-reports/${saved.id}/materials`, {
        expectedRevision: current.serverMaterialsRevision ?? null,
        materials,
      }) as { revision: number };
      current.serverMaterialsRevision = materialResult.revision;
      const materialsCheckResponse = await fetch(`/api/daily-reports/${saved.id}/materials`, { cache: "no-store" });
      const materialsCheckResult = await materialsCheckResponse.json().catch(() => ({}));
      const persistedMaterials = materialsCheckResult.data?.materials as Array<{ material_id: string; material_issue_id: string | null; quantity: number; notes: string }> | undefined;
      const materialKey = (entries: Array<{ material_id: string; material_issue_id: string | null; quantity: number; notes: string }>) => entries
        .map((entry) => ({ material_id: entry.material_id, material_issue_id: entry.material_issue_id ?? null, quantity: Number(entry.quantity), notes: entry.notes || "" }))
        .sort((a, b) => a.material_id.localeCompare(b.material_id));
      const expectedMaterials = materialKey(materials.map((entry) => ({
        material_id: entry.materialId, material_issue_id: entry.issueId ?? null, quantity: entry.quantity, notes: entry.notes || "",
      })));
      if (!materialsCheckResponse.ok || !persistedMaterials || JSON.stringify(materialKey(persistedMaterials)) !== JSON.stringify(expectedMaterials)) {
        throw new Error("The server copy does not match the material quantities on this device. The report was kept here and was not submitted; retry synchronization or ask an administrator to investigate.");
      }
      current.serverPayload = report.payload;
      for (const photo of current.photos) {
        if (!photo.uploaded) {
          const formData = new FormData();
          formData.set("file", photo.blob, photo.name);
          formData.set("photoId", photo.id);
          const response = await fetch(`/api/projects/${report.projectId}/daily-reports/${saved.id}/photos`, { method: "POST", body: formData, cache: "no-store" });
          const uploadResult = await response.json().catch(() => ({}));
          if (!response.ok) {
            const error = new Error(uploadResult.error?.message || "A site photo could not be uploaded.") as Error & { status?: number };
            error.status = response.status;
            throw error;
          }
          photo.uploaded = true;
        }
        const photoCheck = await fetch(`/api/daily-reports/${saved.id}/photos/${photo.id}`, { cache: "no-store" });
        const photoCheckResult = await photoCheck.json().catch(() => ({}));
        if (!photoCheck.ok || !photoCheckResult.data?.url) {
          photo.uploaded = false;
          throw new Error(`The photo “${photo.name}” is not available in secure storage yet. The report remains on this device and was not submitted; retry synchronization while online.`);
        }
      }
      const latest = await getOfflineReport(report.userId, report.projectId, report.reportDate);
      if (latest && latest.updatedAt !== report.updatedAt) {
        await saveOfflineReport({ ...latest, serverReportId: saved.id, serverUpdatedAt: saved.updated_at, serverMaterialsRevision: current.serverMaterialsRevision, serverPayload: report.payload,
          photos: latest.photos.map((photo) => ({ ...photo, uploaded: photo.uploaded || current.photos.some((done) => done.id === photo.id && done.uploaded) })),
          syncStatus: "pending_sync", nextRetryAt: 0 });
        result.pending += 1;
        continue;
      }
      if (current.submitAfterSync) await sendJson(`/api/daily-reports/${saved.id}/submit`, {});
      current.syncStatus = "synced";
      current.lastError = null;
      current.retryCount = 0;
      current.nextRetryAt = 0;
      current.updatedAt = new Date().toISOString();
      await saveOfflineReport(current);
      result.synced += 1;
    } catch (error) {
      const latest = await getOfflineReport(report.userId, report.projectId, report.reportDate);
      if (latest && latest.updatedAt !== report.updatedAt) {
        await saveOfflineReport({ ...latest, serverReportId: current.serverReportId, serverUpdatedAt: current.serverUpdatedAt, serverMaterialsRevision: current.serverMaterialsRevision, serverPayload: current.serverPayload,
          photos: latest.photos.map((photo) => ({ ...photo, uploaded: photo.uploaded || current.photos.some((done) => done.id === photo.id && done.uploaded) })),
          syncStatus: "pending_sync", nextRetryAt: 0 });
        result.pending += 1;
        continue;
      }
      const status = (error as Error & { status?: number }).status;
      if ((status === 409 || status === 412) && !current.serverReportId) {
        try {
          const response = await fetch(`/api/projects/${report.projectId}/daily-reports?reportDate=${encodeURIComponent(report.reportDate)}`, { cache: "no-store" });
          const serverResult = await response.json().catch(() => ({}));
          const server = serverResult.data;
          if (response.ok && server?.status === "draft" && typeof server.idempotency_key === "string") {
            const materialsResponse = await fetch(`/api/daily-reports/${server.id}/materials`, { cache: "no-store" });
            const materialsResult = await materialsResponse.json().catch(() => ({}));
            if (materialsResponse.ok) {
              current.idempotencyKey = server.idempotency_key;
              current.serverReportId = server.id;
              current.serverUpdatedAt = server.updated_at;
              current.serverMaterialsRevision = Number(materialsResult.data?.revision) || 0;
              current.serverPayload = null;
              current.syncStatus = "pending_sync";
              current.lastError = null;
              current.retryCount = 0;
              current.nextRetryAt = 0;
              await saveOfflineReport(current);
              result.pending += 1;
              continue;
            }
          }
        } catch {
          // Keep the original conflict state below when server recovery cannot be confirmed.
        }
      }
      current.lastError = error instanceof Error ? error.message : "Synchronization failed.";
      current.retryCount += 1;
      if (status === 409 || status === 412) {
        current.syncStatus = "conflict";
        result.conflicts += 1;
      } else {
        current.syncStatus = "failed";
        current.nextRetryAt = Date.now() + Math.min(60 * 60 * 1000, 1000 * 2 ** Math.min(current.retryCount, 12));
        result.failed += 1;
      }
      await saveOfflineReport(current);
    }
  }
  result.pending = (await listPendingOfflineReports(userId)).length;
  return result;
}

const activeMaterialSyncs = new Map<string, Promise<SyncResult>>();

export function syncPendingOfflineMaterialRequests(userId: string, projectId: string): Promise<SyncResult> {
  const key = `${userId}:${projectId}`;
  const active = activeMaterialSyncs.get(key);
  if (active) return active;
  const running = runMaterialSync(userId, projectId).finally(() => activeMaterialSyncs.delete(key));
  activeMaterialSyncs.set(key, running);
  return running;
}

async function runMaterialSync(userId: string, projectId: string): Promise<SyncResult> {
  const result: SyncResult = { synced: 0, pending: 0, conflicts: 0, failed: 0 };
  if (typeof navigator !== "undefined" && !navigator.onLine) return result;
  const rows = await listOfflineMaterialRequests(userId, projectId);
  for (const record of rows.filter((item) => ["pending_sync", "failed", "syncing"].includes(item.status) && item.nextRetryAt <= Date.now())) {
    const current: OfflineMaterialRequest = { ...record, status: "syncing", nextRetryAt: Date.now() + 60_000, lastError: null };
    await saveOfflineMaterialRequest(current);
    try {
      const saved = current.serverRequestId && current.serverUpdatedAt && current.serverPayload && JSON.stringify(current.serverPayload) === JSON.stringify(current.payload)
        ? { id: current.serverRequestId, updated_at: current.serverUpdatedAt }
        : await sendJson(`/api/projects/${projectId}`, {
          action: "save_material_request", idempotencyKey: current.idempotencyKey,
          ...current.payload, submit: false, expectedUpdatedAt: current.serverUpdatedAt,
        }) as { id: string; updated_at: string };
      current.serverRequestId = saved.id;
      current.serverUpdatedAt = saved.updated_at;
      current.serverPayload = record.payload;
      const latest = (await listOfflineMaterialRequests(userId, projectId)).find((item) => item.localId === record.localId);
      if (latest && latest.updatedAt !== record.updatedAt) {
        await saveOfflineMaterialRequest({ ...latest, serverRequestId: saved.id, serverUpdatedAt: saved.updated_at, serverPayload: record.payload, status: "pending_sync", nextRetryAt: 0 });
        result.pending++;
        continue;
      }
      current.status = "synced"; current.retryCount = 0; current.nextRetryAt = 0; current.updatedAt = new Date().toISOString();
      await saveOfflineMaterialRequest(current);
      result.synced++;
    } catch (error) {
      const latest = (await listOfflineMaterialRequests(userId, projectId)).find((item) => item.localId === record.localId);
      if (latest && latest.updatedAt !== record.updatedAt) {
        await saveOfflineMaterialRequest({ ...latest, serverRequestId: current.serverRequestId, serverUpdatedAt: current.serverUpdatedAt, serverPayload: current.serverPayload, status: "pending_sync", nextRetryAt: 0 });
        result.pending++;
        continue;
      }
      current.retryCount++;
      current.lastError = error instanceof Error ? error.message : "Material request sync failed.";
      const status = (error as Error & { status?: number }).status;
      current.status = status === 409 || status === 412 ? "conflict" : "failed";
      current.nextRetryAt = current.status === "failed" ? Date.now() + Math.min(60 * 60 * 1000, 1000 * 2 ** Math.min(current.retryCount, 12)) : 0;
      await saveOfflineMaterialRequest(current);
      if (current.status === "conflict") result.conflicts++; else result.failed++;
    }
  }
  result.pending += (await listOfflineMaterialRequests(userId, projectId)).filter((item) => ["pending_sync", "failed", "syncing"].includes(item.status)).length;
  return result;
}
