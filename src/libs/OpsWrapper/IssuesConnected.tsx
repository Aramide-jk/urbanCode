"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { Button, Card } from "@/components";

type Project = { id: string; title: string; location: string };
type Issue = { id: string; project_id: string; daily_report_id: string | null; description: string; urgency: "low"|"normal"|"high"|"critical"; help_required: string; status: "open"|"in_progress"|"resolved"|"closed"; reported_by: string; assigned_to: string | null; created_at: string; updated_at: string };
type Photo = { id: string; issue_id: string; storage_path: string; content_type: string; created_at: string };
type Event = { id: string; issue_id: string; action: string; reason: string; created_at: string };
type Member = { id: string; full_name: string; role: string };
type Result = { issues: Issue[]; photos: Photo[]; events: Event[]; assignableMembers: Member[]; hasMore: boolean };
type Props = { projects: Project[]; role: string; membershipId: string; initialProjectId: string; initialReportId: string };

const Layout = styled.div`
  display:grid;gap:18px;min-width:0;
  h2{margin:0;color:#10263f;font:22px/1.2 var(--font-serif)} h3{margin:0;color:#10263f;font-size:15px}
  p{margin:6px 0 0;color:#65717d;font-size:12px;line-height:1.55}
  label{display:grid;gap:5px;color:#24394c;font-size:11px;font-weight:700}
  input,select,textarea{width:100%;min-width:0;border:1px solid #ddd7cf;border-radius:7px;background:#fff;padding:10px 11px;color:#172a3a;font:inherit;font-size:12px}
  textarea{min-height:88px;resize:vertical}
  .fields{display:grid;grid-template-columns:1fr 1fr;gap:13px;margin:15px 0}.wide{grid-column:1/-1}
  .top{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}.top select{width:min(360px,100%)}
  .notice{padding:12px 14px;border-radius:7px;background:#eaf3ed;color:#245d3b;font-size:12px}.notice.error{background:#fae8e9;color:#8c2440}
  .issue{border:1px solid #e3ddd5;border-radius:9px;padding:16px;background:#fffdf9}
  .issue-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.issue-head strong{color:#10263f;font-size:14px}
  .pill{display:inline-block;border-radius:99px;background:#f2e7ea;color:#7d263b;padding:5px 9px;font-size:10px;font-weight:700;text-transform:capitalize;white-space:nowrap}
  .meta{margin-top:9px;color:#687580;font-size:11px}.details{margin-top:11px;white-space:pre-wrap;color:#263a4b;font-size:12px;line-height:1.5}
  .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.history{margin-top:15px;border-top:1px solid #e8e3dc;padding-top:11px}
  .history div{padding:5px 0;color:#65717d;font-size:11px}.photos{display:flex;gap:9px;flex-wrap:wrap;margin-top:12px}.photos img{width:120px;height:90px;object-fit:cover;border-radius:6px;border:1px solid #e3ddd5}
  .inline-form{margin-top:15px;padding:14px;border:1px solid #e6e0d8;border-radius:7px;background:#f9f7f3}
  .inline-form .actions{margin-top:13px}
  @media(max-width:600px){.fields{grid-template-columns:1fr}.wide{grid-column:auto}.issue{padding:13px}.photos img{width:100px;height:80px}}
`;

const title = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
const date = (value: string) => new Date(value).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });

export default function IssuesConnected({ projects, role, membershipId, initialProjectId, initialReportId }: Props) {
  const [projectId, setProjectId] = useState(projects.some(project => project.id === initialProjectId) ? initialProjectId : projects[0]?.id || "");
  const [reportId, setReportId] = useState(initialReportId);
  const [data, setData] = useState<Result>({ issues: [], photos: [], events: [], assignableMembers: [], hasMore: false });
  const [page, setPage] = useState(0);
  const [description, setDescription] = useState("");
  const [urgency, setUrgency] = useState<Issue["urgency"]>("normal");
  const [helpRequired, setHelpRequired] = useState("");
  const [createKey, setCreateKey] = useState(() => crypto.randomUUID());
  const [editing, setEditing] = useState<{ kind: "manage" | "correct"; issue: Issue } | null>(null);
  const [newStatus, setNewStatus] = useState<Issue["status"]>("open");
  const [assignee, setAssignee] = useState("");
  const [reason, setReason] = useState("");
  const [editKey, setEditKey] = useState(() => crypto.randomUUID());
  const [correctDescription, setCorrectDescription] = useState("");
  const [correctUrgency, setCorrectUrgency] = useState<Issue["urgency"]>("normal");
  const [correctHelp, setCorrectHelp] = useState("");
  const [photoDraft, setPhotoDraft] = useState<{ issueId: string; photoId: string; file: File } | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const sequence = useRef(0);
  const activeProject = useRef(projectId);
  const canManage = ["super_admin", "project_manager", "site_manager"].includes(role);

  const load = useCallback(async (selectedProject: string, nextPage = 0) => {
    if (!selectedProject || selectedProject !== activeProject.current) return;
    const current = ++sequence.current;
    setLoading(true);
    try {
      const response = await fetch(`/api/issues?projectId=${encodeURIComponent(selectedProject)}&page=${nextPage}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Could not load site issues.");
      if (current !== sequence.current) return;
      setData(previous => nextPage === 0 ? result.data : {
        ...result.data,
        issues: [...previous.issues, ...result.data.issues.filter((item: Issue) => !previous.issues.some(old => old.id === item.id))],
        photos: [...previous.photos, ...result.data.photos.filter((item: Photo) => !previous.photos.some(old => old.id === item.id))],
        events: [...previous.events, ...result.data.events.filter((item: Event) => !previous.events.some(old => old.id === item.id))],
      });
      setPage(nextPage);
    } catch (cause) {
      if (current === sequence.current) { setNotice(cause instanceof Error ? cause.message : "Could not load site issues."); setError(true); }
      throw cause;
    } finally { if (current === sequence.current) setLoading(false); }
  }, []);
  useEffect(() => { void load(projectId).catch(() => undefined); }, [projectId, load]);

  const post = async (payload: Record<string, unknown>) => {
    const response = await fetch("/api/issues", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || "Could not save the site issue.");
    return result.data;
  };
  const refreshAfterSave = async (successMessage: string, savedProjectId: string) => {
    try {
      await load(savedProjectId);
      setNotice(successMessage); setError(false);
    } catch {
      setNotice(`${successMessage} The list could not refresh; use Refresh to see the latest record.`); setError(true);
    }
  };
  const create = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setNotice(""); setError(false);
    try {
      await post({ action: "create", issueId: createKey, projectId, dailyReportId: reportId || null,
        description, urgency, helpRequired });
      setCreateKey(crypto.randomUUID()); setDescription(""); setHelpRequired(""); setUrgency("normal"); setReportId("");
      await refreshAfterSave("Issue recorded. Project leadership can now assign and resolve it.", projectId);
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Could not save the site issue."); setError(true); }
    finally { setBusy(false); }
  };
  const beginEdit = (issue: Issue, kind: "manage" | "correct") => {
    setEditing({ issue, kind }); setNewStatus(issue.status); setAssignee(issue.assigned_to || ""); setReason("");
    setEditKey(crypto.randomUUID());
    setCorrectDescription(issue.description); setCorrectUrgency(issue.urgency); setCorrectHelp(issue.help_required);
  };
  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault(); if (!editing) return;
    setBusy(true); setNotice(""); setError(false);
    try {
      if (editing.kind === "manage") await post({ action: "update", issueId: editing.issue.id, status: newStatus,
        assignedTo: assignee || null, reason, idempotencyKey: editKey });
      else await post({ action: "correct", issueId: editing.issue.id, description: correctDescription,
        urgency: correctUrgency, helpRequired: correctHelp, reason, idempotencyKey: editKey });
      setEditing(null); await refreshAfterSave("Issue updated with a recorded history entry.", projectId);
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Could not update the issue."); setError(true); }
    finally { setBusy(false); }
  };
  const uploadPhoto = async () => {
    if (!photoDraft) return;
    setBusy(true); setNotice(""); setError(false);
    try {
      const form = new FormData(); form.set("projectId", projectId); form.set("issueId", photoDraft.issueId);
      form.set("photoId", photoDraft.photoId); form.set("file", photoDraft.file);
      const response = await fetch("/api/issues/evidence", { method: "POST", body: form });
      const result = await response.json(); if (!response.ok) throw new Error(result.error?.message || "Could not upload photograph.");
      setPhotoDraft(null); await refreshAfterSave("Issue photograph attached.", projectId);
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Could not upload photograph."); setError(true); }
    finally { setBusy(false); }
  };
  const nextStatuses: Record<Issue["status"], Issue["status"][]> = {
    open: ["open", "in_progress", "resolved"], in_progress: ["in_progress", "resolved"],
    resolved: ["resolved", "closed", "in_progress"], closed: ["closed", "in_progress"],
  };

  return <Layout>
    <Card><div className="top"><div><h2>Report a site issue</h2><p>Use this for delays, shortages or technical concerns that need an owner and follow-up.</p></div>
      <select aria-label="Project" value={projectId} onChange={event => { const nextId=event.target.value; activeProject.current=nextId; sequence.current++; setData({issues:[],photos:[],events:[],assignableMembers:[],hasMore:false}); setPage(0); setProjectId(nextId); setReportId(""); setEditing(null); setPhotoDraft(null); setNotice(""); }} disabled={!projects.length || busy}>
        {projects.length ? projects.map(project => <option key={project.id} value={project.id}>{project.title} · {project.location}</option>) : <option value="">No assigned project</option>}
      </select></div>
      <p>Issue reporting requires an internet connection. Your daily report drafts remain saved on this device if you are offline.</p>
      {reportId && <p>Linked to synchronized daily report {reportId.slice(0, 8)}.</p>}
      <form onSubmit={create}><div className="fields">
        <label className="wide">What happened?<textarea required minLength={5} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} placeholder="Describe the issue and its impact." /></label>
        <label>Urgency<select value={urgency} onChange={event => setUrgency(event.target.value as Issue["urgency"])}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option></select></label>
        <label>Help needed<input maxLength={1000} value={helpRequired} onChange={event => setHelpRequired(event.target.value)} placeholder="What support is needed?" /></label>
      </div><Button type="submit" variant="primary" disabled={busy || !projectId}>{busy ? "Saving…" : "Report issue"}</Button></form>
    </Card>
    {notice && <div className={`notice ${error ? "error" : ""}`} role={error ? "alert" : "status"}>{notice}</div>}
    <Card><div className="top"><div><h2>Project issues</h2><p>{loading ? "Loading issues…" : `${data.issues.length} shown. Open items need follow-up until resolved.`}</p></div>
      <Button type="button" variant="outline" size="sm" onClick={() => void load(projectId).catch(() => undefined)} disabled={loading || !projectId}>Refresh</Button></div>
      {!loading && data.issues.length === 0 && <p>No issues have been recorded for this project.</p>}
      <div style={{ display: "grid", gap: 12, marginTop: 17 }}>
        {data.issues.map(issue => <article className="issue" key={issue.id}>
          <div className="issue-head"><div><strong>{issue.description}</strong><div className="meta">Reported {date(issue.created_at)}{issue.daily_report_id ? ` · Daily report ${issue.daily_report_id.slice(0, 8)}` : ""}</div></div><span className="pill">{title(issue.urgency)} · {title(issue.status)}</span></div>
          {issue.help_required && <div className="details"><strong>Help needed:</strong> {issue.help_required}</div>}
          <div className="meta">Owner: {data.assignableMembers.find(member => member.id === issue.assigned_to)?.full_name || (issue.assigned_to ? "Assigned team member" : "Unassigned")}</div>
          {data.photos.some(photo => photo.issue_id === issue.id) && <div className="photos">{data.photos.filter(photo => photo.issue_id === issue.id).map(photo => <a key={photo.id} href={`/api/issues/evidence?photoId=${encodeURIComponent(photo.id)}`} target="_blank" rel="noreferrer"><img src={`/api/issues/evidence?photoId=${encodeURIComponent(photo.id)}`} alt="Site issue evidence" /></a>)}</div>}
          <div className="actions">
            {canManage && <><Button type="button" variant="outline" size="sm" onClick={() => beginEdit(issue, "manage")}>Assign or update</Button><Button type="button" variant="outline" size="sm" onClick={() => beginEdit(issue, "correct")} disabled={!["open", "in_progress"].includes(issue.status)}>Correct details</Button></>}
            {["open", "in_progress"].includes(issue.status) && (canManage || issue.reported_by === membershipId || issue.assigned_to === membershipId) && <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>Add photo<input type="file" accept="image/jpeg,image/png,image/webp" style={{ maxWidth: 220 }} onChange={event => { const file = event.target.files?.[0]; if (file) setPhotoDraft({ issueId: issue.id, photoId: crypto.randomUUID(), file }); }} /></label>}
            {photoDraft?.issueId === issue.id && <Button type="button" variant="primary" size="sm" disabled={busy} onClick={() => void uploadPhoto()}>{busy ? "Uploading…" : "Upload photo"}</Button>}
          </div>
          {editing?.issue.id === issue.id && <form className="inline-form" onSubmit={saveEdit}>
            <h3>{editing.kind === "manage" ? "Assignment and status" : "Controlled correction"}</h3><div className="fields">
              {editing.kind === "manage" ? <><label>Status<select value={newStatus} onChange={event => setNewStatus(event.target.value as Issue["status"])}>{nextStatuses[issue.status].map(value => <option key={value} value={value}>{title(value)}</option>)}</select></label><label>Assigned owner<select value={assignee} onChange={event => setAssignee(event.target.value)}><option value="">Unassigned</option>{data.assignableMembers.map(member => <option value={member.id} key={member.id}>{member.full_name} · {title(member.role)}</option>)}</select></label></> : <><label className="wide">Corrected description<textarea required minLength={5} maxLength={2000} value={correctDescription} onChange={event => setCorrectDescription(event.target.value)} /></label><label>Urgency<select value={correctUrgency} onChange={event => setCorrectUrgency(event.target.value as Issue["urgency"])}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option></select></label><label>Help needed<input maxLength={1000} value={correctHelp} onChange={event => setCorrectHelp(event.target.value)} /></label></>}
              <label className="wide">Reason for change<input required minLength={3} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} placeholder="Why is this change needed?" /></label>
            </div><div className="actions"><Button type="submit" variant="primary" size="sm" disabled={busy}>{busy ? "Saving…" : "Save with history"}</Button><Button type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>Cancel</Button></div>
          </form>}
          {data.events.some(event => event.issue_id === issue.id) && <div className="history"><h3>History</h3>{data.events.filter(event => event.issue_id === issue.id).map(event => <div key={event.id}>{title(event.action)} · {date(event.created_at)}{event.reason ? ` · ${event.reason}` : ""}</div>)}</div>}
        </article>)}
      </div>
      {data.hasMore && <div className="actions"><Button type="button" variant="outline" disabled={loading} onClick={() => void load(projectId, page + 1).catch(() => undefined)}>Load older issues</Button></div>}
    </Card>
  </Layout>;
}
