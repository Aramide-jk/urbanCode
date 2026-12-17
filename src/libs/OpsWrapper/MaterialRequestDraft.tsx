"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@/components";
import {
  cacheProjectMaterials, getCachedMaterials, listOfflineMaterialRequests, saveOfflineMaterialRequest,
  syncPendingOfflineMaterialRequests, type CachedMaterial, type OfflineMaterialRequest,
} from "@/lib/offline";

type Line = { materialId: string; requestedQuantity: number; notes: string };

export default function MaterialRequestDraft({ userId, projectId }: { userId: string; projectId: string }) {
  const [materials, setMaterials] = useState<CachedMaterial[]>([]);
  const [drafts, setDrafts] = useState<OfflineMaterialRequest[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [purpose, setPurpose] = useState("");
  const [neededBy, setNeededBy] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const selectedDraft = drafts.find((item) => item.localId === selectedId);
  const submitted = selectedDraft?.status === "submitted";

  const refresh = async () => setDrafts(await listOfflineMaterialRequests(userId, projectId));

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const cached = await getCachedMaterials(userId, projectId);
        if (active) setMaterials(cached);
        if (navigator.onLine) {
          const response = await fetch(`/api/projects/${projectId}?view=materials`, { cache: "no-store" });
          const result = await response.json();
          if (response.ok && active) {
            const available = (result.data ?? []) as CachedMaterial[];
            await cacheProjectMaterials(userId, projectId, available);
            setMaterials(available.filter((item) => item.active));
          }
        }
        if (active) await refresh();
      } catch { if (active) setMessage("Material names could not be loaded. Existing drafts remain on this device."); }
    })();
    return () => { active = false; };
  }, [userId, projectId]);

  useEffect(() => {
    const sync = () => { if (!navigator.onLine) return; void syncPendingOfflineMaterialRequests(userId, projectId).then(refresh).catch(() => setMessage("Request drafts remain on this device until synchronization succeeds.")); };
    sync();
    window.addEventListener("online", sync);
    const onVisible = () => { if (document.visibilityState === "visible") sync(); };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(sync, 30_000);
    return () => { window.removeEventListener("online", sync); document.removeEventListener("visibilitychange", onVisible); window.clearInterval(timer); };
  }, [userId, projectId]);

  const selectDraft = (id: string) => {
    setSelectedId(id);
    const draft = drafts.find((item) => item.localId === id);
    setPurpose(draft?.payload.purpose ?? "");
    setNeededBy(draft?.payload.neededBy ?? "");
    setLines(draft?.payload.items ?? []);
    setMessage("");
  };

  const saveDraft = async () => {
    if (submitted) { setMessage("This request was already submitted. Start a new request to make changes."); return; }
    setBusy(true);
    try {
      const previous = selectedDraft;
      const validLines = lines.every((item) => item.materialId && Number.isFinite(item.requestedQuantity) && item.requestedQuantity > 0);
      const uniqueMaterials = new Set(lines.map((item) => item.materialId)).size === lines.length;
      const record: OfflineMaterialRequest = {
        localId: previous?.localId ?? crypto.randomUUID(), userId, projectId,
        idempotencyKey: previous?.idempotencyKey ?? crypto.randomUUID(),
        payload: { purpose: purpose.trim(), neededBy: neededBy || null, items: lines },
        serverPayload: previous?.serverPayload ?? null,
        status: previous?.status === "conflict" ? "conflict" : validLines && uniqueMaterials ? "pending_sync" : "local_draft",
        serverRequestId: previous?.serverRequestId ?? null,
        serverUpdatedAt: previous?.serverUpdatedAt ?? null,
        retryCount: 0, nextRetryAt: 0, lastError: previous?.status === "conflict" ? previous.lastError : null,
        updatedAt: new Date().toISOString(),
      };
      await saveOfflineMaterialRequest(record);
      setSelectedId(record.localId);
      await refresh();
      setMessage(record.status === "conflict" ? "This draft conflicts with the server and needs review." : record.status === "local_draft" ? "Draft saved on this device. Complete its material lines before synchronization." : navigator.onLine ? "Draft saved on this device. Synchronizing…" : "Draft saved offline. It will synchronize when connected.");
      if (navigator.onLine && record.status === "pending_sync") {
        const outcome = await syncPendingOfflineMaterialRequests(userId, projectId);
        await refresh();
        if (outcome.conflicts) setMessage("A server conflict needs review. The local draft is still safe.");
        else if (outcome.failed) setMessage("Sync failed. This device will retry the saved draft.");
        else setMessage("Draft synchronized. Submission still requires an online action.");
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save this request draft."); }
    finally { setBusy(false); }
  };

  const submitOnline = async () => {
    if (!navigator.onLine) { setMessage("Connect to the internet before submitting a material request for approval."); return; }
    if (lines.length === 0 || lines.some((item) => !item.materialId || !Number.isFinite(item.requestedQuantity) || item.requestedQuantity <= 0)) {
      setMessage("Add at least one material with a positive quantity before submitting."); return;
    }
    setBusy(true);
    try {
      const current = selectedDraft;
      if (!current || current.status !== "synced") { setMessage("Save and synchronize this draft before submitting it."); return; }
      if (JSON.stringify(current.payload) !== JSON.stringify({ purpose: purpose.trim(), neededBy: neededBy || null, items: lines })) {
        setMessage("Save your latest changes and synchronize them before submitting."); return;
      }
      const response = await fetch(`/api/projects/${projectId}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_material_request", idempotencyKey: current.idempotencyKey, ...current.payload, submit: true, expectedUpdatedAt: current.serverUpdatedAt }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "The request could not be submitted.");
      await saveOfflineMaterialRequest({ ...current, status: "submitted", serverRequestId: result.data.id, serverUpdatedAt: result.data.updated_at, updatedAt: new Date().toISOString() });
      await refresh();
      setMessage("Material request submitted for approval. Stock has not changed.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "The request could not be submitted."); }
    finally { setBusy(false); }
  };

  const fieldStyle = { width: "100%", padding: "9px 10px", border: "1px solid var(--uc-line)", borderRadius: 6, background: "#fff" };
  return <Card style={{ padding: 18, border: "1px solid var(--uc-line)" }}>
    <h2 style={{ color: "var(--uc-navy)", fontSize: 21, marginBottom: 5 }}>Material request</h2>
    <p style={{ color: "var(--uc-grey)", fontSize: 12, marginBottom: 14 }}>Prepare a draft on site, even without connectivity. Approval and stock release require an online decision.</p>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10, marginBottom: 12 }}>
      <label style={{ fontSize: 12 }}>Saved drafts<select aria-label="Saved material requests" value={selectedId} onChange={(event) => selectDraft(event.target.value)} style={fieldStyle}><option value="">New request</option>{drafts.map((draft) => <option key={draft.localId} value={draft.localId}>{draft.payload.purpose || "Untitled request"} · {draft.status.replaceAll("_", " ")}</option>)}</select></label>
      <label style={{ fontSize: 12 }}>Needed by<input type="date" value={neededBy} onChange={(event) => setNeededBy(event.target.value)} disabled={submitted} style={fieldStyle} /></label>
    </div>
    <label style={{ display: "block", fontSize: 12, marginBottom: 12 }}>Purpose<input value={purpose} onChange={(event) => setPurpose(event.target.value)} maxLength={2000} disabled={submitted} placeholder="e.g. Ground floor plumbing work" style={fieldStyle} /></label>
    {lines.map((line, index) => <div key={index} style={{ display: "grid", gridTemplateColumns: "minmax(120px,2fr) minmax(75px,1fr) auto", gap: 8, marginBottom: 8 }}>
      <select aria-label={`Material ${index + 1}`} value={line.materialId} onChange={(event) => setLines((items) => items.map((item, row) => row === index ? { ...item, materialId: event.target.value } : item))} disabled={submitted} style={fieldStyle}><option value="">Choose material</option>{materials.map((material) => <option key={material.id} value={material.id}>{material.name} ({material.unit})</option>)}</select>
      <input aria-label={`Quantity ${index + 1}`} type="number" min="0.001" step="0.001" value={line.requestedQuantity || ""} onChange={(event) => setLines((items) => items.map((item, row) => row === index ? { ...item, requestedQuantity: Number(event.target.value) } : item))} disabled={submitted} placeholder="Quantity" style={fieldStyle} />
      <button type="button" aria-label={`Remove material ${index + 1}`} onClick={() => setLines((items) => items.filter((_, row) => row !== index))} disabled={submitted} style={{ border: "1px solid var(--uc-line)", borderRadius: 6, background: "#fff", padding: "0 12px" }}>×</button>
    </div>)}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}><Button type="button" variant="outline" size="sm" onClick={() => setLines((items) => [...items, { materialId: "", requestedQuantity: 0, notes: "" }])} disabled={!materials.length || submitted}>Add material</Button><Button type="button" variant="outline" size="sm" onClick={() => void saveDraft()} disabled={busy || submitted}>Save draft</Button><Button type="button" variant="primary" size="sm" onClick={() => void submitOnline()} disabled={busy || selectedDraft?.status !== "synced"}>Submit online</Button></div>
    {message && <p role="status" style={{ color: "var(--uc-wine)", fontSize: 12, marginTop: 12 }}>{message}</p>}
  </Card>;
}
