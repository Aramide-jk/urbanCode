"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Button, Card, Pill } from "@/components";
import { adminNavLinks, projectManagerNavLinks } from "./Overview";

type Project = { id: string; title: string; location: string };
type Photo = { id: string; file_name: string; visibility_status: "pending_review" | "approved" | "internal_only" };
type Material = { id: string; quantity: number; notes: string; material_issue_id: string | null;
  reconciled_movement_id: string | null; reconciled_issue_event_id: string | null;
  material_catalog: { name: string; unit: string } | null };
type Workforce = { id: string; trade_name: string; activity_description: string; headcount: number };
type Report = { id: string; project_id: string; report_date: string; status: string; client_visible: boolean; shared_at?: string | null;
  activities: string; challenges: string; safety_observations: string; weather?: string; temperature_c?: number | null;
  reported_phase?: string | null; reported_progress_percentage?: number | null; daily_report_workforce?: Workforce[];
  daily_report_photos: Photo[]; daily_report_materials?: Material[] };
const reportDate = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" });

const ReportCard = styled(Card)`
  padding: 18px; margin-bottom: 14px; border: 1px solid var(--uc-line); background: #fffdf9;
  h2{color:var(--uc-navy);font-size:18px;margin:6px 0}
  p{font-size:12px;line-height:1.55;color:var(--uc-grey)}
  .photos{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-top:16px}
  .photo{border:1px solid var(--uc-line);border-radius:8px;overflow:hidden;background:#fff}
  .photo img{display:block;width:100%;height:130px;object-fit:cover;background:#eee}
  .photo-body{padding:10px}.photo-body strong{font-size:11px;color:var(--uc-navy);overflow-wrap:anywhere}
  .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
  textarea{width:100%;min-height:60px;margin-top:12px;padding:10px;border:1px solid var(--uc-line);border-radius:6px;font-size:12px}
`;

export default function ApprovalGateConnected() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [historyReports, setHistoryReports] = useState<Report[]>([]);
  const [view, setView] = useState<"queue" | "history">("queue");
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [userName, setUserName] = useState("UrbanCode reviewer");
  const [roleTitle, setRoleTitle] = useState("Project leadership");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const [meResponse, projectsResponse] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }), fetch("/api/projects", { cache: "no-store" }),
      ]);
      const me = await meResponse.json();
      const projectResult = await projectsResponse.json();
      if (!meResponse.ok || !projectsResponse.ok) throw new Error(me.error?.message || projectResult.error?.message || "Could not load the review workspace.");
      const assigned = (projectResult.data ?? []) as Project[];
      setProjects(assigned);
      setUserName(me.data?.fullName || "UrbanCode reviewer");
      setRoleTitle((me.data?.memberships?.[0]?.role || "project_manager").replaceAll("_", " "));
      const responses = await Promise.all(assigned.map(async (project) => {
        const response = await fetch(`/api/projects/${project.id}/daily-reports`, { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error?.message || `Could not load reports for ${project.title}.`);
        return (result.data ?? []) as Report[];
      }));
      const all = responses.flat();
      const queue = all.filter((report) => report.status === "pending_review" || (report.status === "approved" && !report.client_visible));
      const history = all.filter((report) => report.status === "approved" && report.client_visible)
        .sort((a, b) => b.report_date.localeCompare(a.report_date));
      setReports(queue);
      setHistoryReports(history);
      const entries = await Promise.all([...queue, ...history].flatMap((report) => (report.daily_report_photos ?? []).map(async (photo) => {
        const response = await fetch(`/api/daily-reports/${report.id}/photos/${photo.id}`, { cache: "no-store" });
        if (!response.ok) return [photo.id, ""] as const;
        const result = await response.json();
        return [photo.id, result.data?.url || ""] as const;
      })));
      setPhotoUrls(Object.fromEntries(entries));
      setMessage("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load site reports."); setReports([]); setHistoryReports([]); }
    finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, []);

  const decidePhoto = async (reportId: string, photoId: string, decision: "approved" | "internal_only") => {
    if (!navigator.onLine) { setMessage("Connect to the internet before reviewing photographs."); return; }
    setBusyId(photoId);
    try {
      const response = await fetch(`/api/daily-reports/${reportId}/photos/${photoId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "The photo decision was not saved.");
      setReports((current) => current.map((report) => report.id === reportId ? { ...report, daily_report_photos: report.daily_report_photos.map((photo) => photo.id === photoId ? { ...photo, visibility_status: decision } : photo) } : report));
      setMessage(decision === "approved" ? "Photo approved for the client after report verification." : "Photo kept internal.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "The photo decision failed."); }
    finally { setBusyId(""); }
  };

  const decideReport = async (report: Report, decision: "approved" | "rejected" | "correction_requested") => {
    if (!navigator.onLine) { setMessage("Connect to the internet before reviewing a site report."); return; }
    if (decision === "approved" && report.daily_report_photos.some((photo) => photo.visibility_status === "pending_review")) {
      setMessage("Review each photograph before approving this report."); return;
    }
    const comment = comments[report.id]?.trim() || "";
    if (decision !== "approved" && !comment) { setMessage("Add a reason before rejecting or requesting a correction."); return; }
    setBusyId(report.id);
    try {
      const response = await fetch(`/api/daily-reports/${report.id}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, comments: comment }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "The report decision was not saved.");
      if (decision === "approved") await load();
      else setReports((current) => current.filter((item) => item.id !== report.id));
      window.dispatchEvent(new Event("urbancode:approvals-changed"));
      setMessage(decision === "approved" ? "Report verified. Choose Share with client when its summary is ready." : "The report decision was recorded in the audit history.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "The report decision failed."); }
    finally { setBusyId(""); }
  };

  const shareReport = async (report: Report) => {
    if (!navigator.onLine) { setMessage("Connect to the internet before sharing a report."); return; }
    setBusyId(report.id); setMessage("");
    try {
      const response = await fetch(`/api/daily-reports/${report.id}/review`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visible: true }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "The report could not be shared.");
      setReports((current) => current.filter((item) => item.id !== report.id));
      setHistoryReports((current) => [
        { ...report, client_visible: true, shared_at: result.data?.shared_at || new Date().toISOString() },
        ...current.filter((item) => item.id !== report.id),
      ].sort((a, b) => b.report_date.localeCompare(a.report_date)));
      window.dispatchEvent(new Event("urbancode:approvals-changed"));
      setMessage("The verified report is now visible to its client.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "The report could not be shared."); }
    finally { setBusyId(""); }
  };

  return <WorkspaceShell roleTitle={roleTitle} userName={userName} userSubtitle="Site report review" links={roleTitle==="project manager"?projectManagerNavLinks:adminNavLinks} badgeLabel="Curation & Quality Gate" headerTitle="Client Visibility Approval Gate" headerSubtitle="Review site reports and choose which photographs clients may see." actions={<Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={loading}>Refresh queue</Button>}>
    {message && <p role="status" style={{ padding: 12, marginBottom: 15, background: "#f5e8eb", color: "var(--uc-wine)", borderRadius: 6, fontSize: 12 }}>{message}</p>}
    <nav aria-label="Site report views" style={{ display: "flex", gap: 8, marginBottom: 16 }}>
      <Button type="button" variant={view === "queue" ? "primary" : "outline"} size="sm" aria-pressed={view === "queue"} onClick={() => setView("queue")}>Review queue ({reports.length})</Button>
      <Button type="button" variant={view === "history" ? "primary" : "outline"} size="sm" aria-pressed={view === "history"} onClick={() => setView("history")}>Shared history ({historyReports.length})</Button>
    </nav>
    {loading && <p role="status">Loading site reports…</p>}
    {!loading && view === "queue" && reports.length === 0 && <Card style={{ padding: 20 }}><p>No site reports are awaiting review or sharing. Shared reports are available in Shared history.</p></Card>}
    {!loading && view === "history" && historyReports.length === 0 && <Card style={{ padding: 20 }}><p>No reports have been shared with clients yet.</p></Card>}
    {view === "history" && historyReports.map((report) => <ReportCard key={report.id}>
      <Pill tone="green">Approved · shared with client</Pill>
      <h2>{projects.find((project) => project.id === report.project_id)?.title || "Project"} · {reportDate(report.report_date)}</h2>
      {report.shared_at && <p>Shared {new Date(report.shared_at).toLocaleString("en-NG")}</p>}
      {report.reported_phase && <p><strong>Construction phase:</strong> {report.reported_phase}</p>}
      {report.reported_progress_percentage != null && <p><strong>Reported progress:</strong> {report.reported_progress_percentage}%</p>}
      <p>{report.activities}</p>
      {report.challenges && <p><strong>Challenges / delays:</strong> {report.challenges}</p>}
      {report.safety_observations && <p><strong>Safety &amp; quality:</strong> {report.safety_observations}</p>}
      {(report.weather || report.temperature_c != null) && <p><strong>Weather:</strong> {[report.weather, report.temperature_c != null ? `${report.temperature_c}°C` : ""].filter(Boolean).join(" · ")}</p>}
      {Boolean(report.daily_report_workforce?.length) && <section aria-label="Reported workforce" style={{ marginTop: 12 }}><strong>Workforce</strong><ul>{report.daily_report_workforce!.map((entry) => <li key={entry.id}>{entry.trade_name}: {entry.headcount}{entry.activity_description ? ` · ${entry.activity_description}` : ""}</li>)}</ul></section>}
      {Boolean(report.daily_report_materials?.length) && <section aria-label="Reported material consumption" style={{ marginTop: 12 }}><strong>Materials used</strong><ul>{report.daily_report_materials!.map((entry) => <li key={entry.id}>{entry.material_catalog?.name || "Material"} · {Number(entry.quantity).toLocaleString("en-NG")} {entry.material_catalog?.unit || "units"}{entry.notes ? ` — ${entry.notes}` : ""}</li>)}</ul></section>}
      {(report.daily_report_photos ?? []).length > 0 && <div className="photos">{report.daily_report_photos.map((photo) => <div className="photo" key={photo.id}>
        {photoUrls[photo.id] ? <img src={photoUrls[photo.id]} alt={photo.file_name} /> : <div style={{ height: 130, display: "grid", placeItems: "center", fontSize: 11 }}>Photo unavailable in storage</div>}
        <div className="photo-body"><strong>{photo.file_name}</strong><p>{photo.visibility_status.replaceAll("_", " ")}</p></div>
      </div>)}</div>}
    </ReportCard>)}
    {view === "queue" && reports.map((report) => <ReportCard key={report.id}>
      <Pill tone={report.status === "approved" ? "green" : "amber"}>{report.status === "approved" ? "Verified · awaiting client sharing" : "Pending review"}</Pill>
      <h2>{projects.find((project) => project.id === report.project_id)?.title || "Project"} · {reportDate(report.report_date)}</h2>
      <p>{report.activities}</p>
      {report.challenges && <p><strong>Challenges:</strong> {report.challenges}</p>}
      {report.safety_observations && <p><strong>Safety:</strong> {report.safety_observations}</p>}
      {Boolean(report.daily_report_materials?.length) && <section aria-label="Reported material consumption" style={{ marginTop: 16, padding: 12, border: "1px solid var(--uc-line)", borderRadius: 6 }}>
        <h3 style={{ fontSize: 14 }}>Material consumption</h3>
        <p>Approval reconciles these quantities with issued material or project stock. Check them against the work and delivery records.</p>
        <ul>{report.daily_report_materials!.map((entry) => <li key={entry.id} style={{ marginTop: 8, fontSize: 12 }}>
          <strong>{entry.material_catalog?.name || "Material"}</strong> · {Number(entry.quantity).toLocaleString("en-NG")} {entry.material_catalog?.unit || "units"}
          {entry.notes && <span> — {entry.notes}</span>}
          <span> · {entry.material_issue_id ? "Issued stock" : "Direct project stock"} · {entry.reconciled_movement_id || entry.reconciled_issue_event_id ? "Reconciled" : "Pending reconciliation"}</span>
        </li>)}</ul>
      </section>}
      {(report.daily_report_photos ?? []).length > 0 && <div className="photos">{report.daily_report_photos.map((photo) => <div className="photo" key={photo.id}>
        {photoUrls[photo.id] ? <img src={photoUrls[photo.id]} alt={photo.file_name} /> : <div style={{ height: 130, display: "grid", placeItems: "center", fontSize: 11 }}>Photo preview unavailable</div>}
        <div className="photo-body"><strong>{photo.file_name}</strong><p>{photo.visibility_status.replaceAll("_", " ")}</p>
          {report.status === "pending_review" && photo.visibility_status === "pending_review" && <div className="actions"><Button type="button" variant="primary" size="sm" onClick={() => void decidePhoto(report.id, photo.id, "approved")} disabled={Boolean(busyId)}>Show client</Button><Button type="button" variant="outline" size="sm" onClick={() => void decidePhoto(report.id, photo.id, "internal_only")} disabled={Boolean(busyId)}>Keep internal</Button></div>}
        </div></div>)}</div>}
      {report.status === "pending_review" ? <><label style={{ display: "block", marginTop: 16, fontSize: 11, color: "var(--uc-navy)" }}>Review notes<textarea value={comments[report.id] || ""} onChange={(event) => setComments((current) => ({ ...current, [report.id]: event.target.value }))} placeholder="Required for rejection or correction request" maxLength={3000} /></label>
      <div className="actions"><Button type="button" variant="primary" size="sm" onClick={() => void decideReport(report, "approved")} disabled={Boolean(busyId)}>Approve report</Button><Button type="button" variant="outline" size="sm" onClick={() => void decideReport(report, "correction_requested")} disabled={Boolean(busyId)}>Request correction</Button><Button type="button" variant="outline" size="sm" onClick={() => void decideReport(report, "rejected")} disabled={Boolean(busyId)}>Reject</Button></div></> : <div className="actions"><Button type="button" variant="primary" size="sm" onClick={() => void shareReport(report)} disabled={Boolean(busyId)}>Share with client</Button></div>}
    </ReportCard>)}
  </WorkspaceShell>;
}
