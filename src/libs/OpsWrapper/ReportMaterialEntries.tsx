"use client";
import { useEffect, useState } from "react";
import { Button, Card } from "@/components";
import { cacheProjectMaterialIssues, cacheProjectMaterials, getCachedMaterialIssues, getCachedMaterials,
  type CachedMaterial, type CachedMaterialIssue } from "@/lib/offline";
export type MaterialEntry = { materialId: string; issueId?: string | null; quantity: number; notes: string };
export default function ReportMaterialEntries({ userId, membershipId, projectId, entries, onChange, disabled }: {
  userId: string; membershipId: string | null; projectId: string; entries: MaterialEntry[];
  onChange: (entries: MaterialEntry[]) => void; disabled: boolean }) {
  const [materials, setMaterials] = useState<CachedMaterial[]>([]);
  const [issues, setIssues] = useState<CachedMaterialIssue[]>([]);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const cached = await getCachedMaterials(userId, projectId);
        if (active) setMaterials(cached);
        const cachedIssues = await getCachedMaterialIssues(userId, projectId);
        if (active) setIssues(cachedIssues);
        if (!navigator.onLine) return;
        const response = await fetch(`/api/projects/${projectId}?view=materials`, { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error?.message || "Could not load materials.");
        await cacheProjectMaterials(userId, projectId, result.data ?? []);
        if (active) setMaterials((result.data ?? []).filter((item: CachedMaterial) => item.active));
        const issueResponse = await fetch(`/api/projects/${projectId}?view=material_issues`, { cache: "no-store" });
        const issueResult = await issueResponse.json();
        if (!issueResponse.ok) throw new Error(issueResult.error?.message || "Could not load issued materials.");
        await cacheProjectMaterialIssues(userId, projectId, issueResult.data ?? []);
        if (active) setIssues(issueResult.data ?? []);
      } catch (error) { if (active) setMessage(error instanceof Error ? error.message : "Using cached materials."); }
    })();
    return () => { active = false; };
  }, [userId, projectId]);
  const update = (index: number, patch: Partial<MaterialEntry>) => onChange(entries.map((entry, position) => position === index ? { ...entry, ...patch } : entry));
  const availableIssues = (materialId: string) => issues.filter(issue => issue.material_id === materialId
    && issue.recipient_membership_id === membershipId
    && Number(issue.quantity) > Number(issue.consumed_quantity) + Number(issue.returned_quantity));
  return <Card><h2>Materials used today</h2><p className="support">Quantities remain provisional until this report is verified and reconciled with server stock. Save the report to keep these entries on this device.</p>
    {message && <p role="status">{message}</p>}
    {entries.map((entry, index) => <fieldset key={index} disabled={disabled} style={{ border: "1px solid var(--uc-line)", padding: 12, marginTop: 12, display: "flex", flexWrap: "wrap", gap: 12 }}>
      <legend>Material {index + 1}</legend>
      <label>Material <select value={entry.materialId} onChange={(event) => update(index, { materialId: event.target.value, issueId: null })}>
        {!materials.some((item) => item.id === entry.materialId) && <option value={entry.materialId}>Previously selected material</option>}
        {materials.filter((item) => item.id === entry.materialId || !entries.some((line) => line.materialId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}
      </select></label>
      {availableIssues(entry.materialId).length > 0 && <label>Issued stock <select value={entry.issueId ?? ""}
        onChange={(event) => update(index, { issueId: event.target.value || null })}>
        <option value="">Choose an issue</option>
        {availableIssues(entry.materialId).map(issue => <option key={issue.id} value={issue.id}>
          {issue.activity} · {Number(issue.quantity) - Number(issue.consumed_quantity) - Number(issue.returned_quantity)} remaining
        </option>)}
      </select></label>}
      <label>Quantity <input type="number" min="0.001" max="999999999" step="0.001" value={entry.quantity} onChange={(event) => update(index, { quantity: Number(event.target.value) })} style={{ width: 110 }} /></label>
      <label>Activity <input value={entry.notes} maxLength={1000} onChange={(event) => update(index, { notes: event.target.value })} /></label>
      {availableIssues(entry.materialId).length > 0 && !entry.issueId && <p className="support" style={{ width: "100%" }}>
        Select the issue that supplied this work. Its remaining amount may change before synchronization and verification.
      </p>}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange(entries.filter((_, position) => position !== index))}>Remove</Button>
    </fieldset>)}
    {!materials.length && <p className="support">Synchronize this project online to load its material names.</p>}
    <Button type="button" variant="outline" size="sm" style={{ marginTop: 14 }} disabled={disabled || !materials.some((item) => !entries.some((entry) => entry.materialId === item.id))} onClick={() => {
      const first = materials.find((item) => !entries.some((entry) => entry.materialId === item.id));
      if (first) onChange([...entries, { materialId: first.id, issueId: null, quantity: 1, notes: "" }]);
    }}>Add material</Button>
  </Card>;
}
