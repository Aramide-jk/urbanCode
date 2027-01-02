"use client";

import { useCallback, useEffect, useState } from "react";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Button, Card } from "@/components";
import { adminNavLinks } from "./Overview";

type Role = "super_admin" | "project_manager" | "site_manager" | "site_engineer" | "storekeeper" | "architect" | "structural_engineer" | "quantity_surveyor" | "procurement_officer" | "accountant" | "client" | "consultant";
type Responsibility = "procurement" | "accounting" | "storekeeping" | "site_reporting";
type Project = { id: string; title: string; location: string };
type Member = { id: string; user_id: string; email: string | null; role: Role; status: string; profile: { full_name: string; phone: string | null } | null;
  projects: { project_id: string; access_kind: string }[]; responsibilities: { project_id: string; responsibility: Responsibility }[] };
type Invitation = { id: string; email: string; role: Role; project_ids: string[]; expires_at: string; accepted_at: string | null; accepted_by: string | null; revoked_at: string | null };
type TeamData = { members: Member[]; invitations: Invitation[]; removalReady: boolean };

const roles: Role[] = ["super_admin", "project_manager", "site_manager", "site_engineer", "storekeeper", "architect", "structural_engineer", "quantity_surveyor", "procurement_officer", "accountant", "client", "consultant"];
const responsibilities: Responsibility[] = ["procurement", "accounting", "storekeeping", "site_reporting"];
const label = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

const Layout = styled.div`
  display:grid;grid-template-columns:minmax(280px,420px) minmax(0,1fr);gap:20px;align-items:start;
  h2{color:var(--uc-navy);font-size:19px;margin:0 0 6px}p{color:var(--uc-grey);font-size:12px;line-height:1.55}
  label{display:block;color:var(--uc-navy);font-size:11px;font-weight:700;margin:14px 0 5px}
  input,select{width:100%;padding:11px;border:1px solid var(--uc-line);border-radius:5px;background:#fff;color:var(--uc-ink);font:inherit;font-size:12px}
  .project-list{max-height:180px;overflow:auto;border:1px solid var(--uc-line);border-radius:5px;padding:8px 12px;margin:8px 0 16px}
  .project-list label{display:flex;align-items:center;gap:8px;font-weight:400;margin:8px 0}.project-list input{width:auto}
  .row{padding:15px 0;border-bottom:1px solid var(--uc-line);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
  .row:last-child{border-bottom:0}.row strong{display:block;color:var(--uc-navy);font-size:13px}.row small{display:block;color:var(--uc-grey);font-size:11px;margin-top:3px}
  .actions{display:flex;gap:8px;flex-wrap:wrap}.section{margin-bottom:20px}
  @media(max-width:900px){grid-template-columns:1fr}
`;

export default function TeamPermissionsConnected() {
  const [team, setTeam] = useState<TeamData>({ members: [], invitations: [], removalReady: true });
  const [projects, setProjects] = useState<Project[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("site_engineer");
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [inviteLink, setInviteLink] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [editRole, setEditRole] = useState<Role>("site_engineer");
  const [editStatus, setEditStatus] = useState<"active" | "suspended">("active");
  const [editProjects, setEditProjects] = useState<string[]>([]);
  const [responsibilityProjectId, setResponsibilityProjectId] = useState("");
  const [editResponsibilities, setEditResponsibilities] = useState<Responsibility[]>([]);
  const [expectedResponsibilities, setExpectedResponsibilities] = useState<Responsibility[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [teamResponse, projectsResponse] = await Promise.all([
        fetch("/api/team", { cache: "no-store" }), fetch("/api/projects", { cache: "no-store" }),
      ]);
      const [teamResult, projectsResult] = await Promise.all([teamResponse.json(), projectsResponse.json()]);
      if (!teamResponse.ok || !projectsResponse.ok) throw new Error(teamResult.error?.message || projectsResult.error?.message || "Could not load team access.");
      setTeam(teamResult.data as TeamData);
      setProjects((projectsResult.data ?? []) as Project[]);
      setMessage("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load team access."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const post = async (payload: unknown) => {
    const response = await fetch("/api/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || "The team change could not be saved.");
    return result.data;
  };
  const toggle = (id: string, values: string[], setValues: (value: string[]) => void) =>
    setValues(values.includes(id) ? values.filter((value) => value !== id) : [...values, id]);

  const invite = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const result = await post({ action: "invite", email: email.trim(), role, projectIds: selectedProjects });
      setInviteLink(result.link); setEmail(""); setSelectedProjects([]);
      await load(); setMessage("Invitation created. Copy its link now; it is shown only once.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not create the invitation."); }
    finally { setBusy(false); }
  };
  const revoke = async (id: string) => {
    setBusy(true); setMessage("");
    try { await post({ action: "revoke_invitation", invitationId: id }); await load(); setMessage("Invitation revoked."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not revoke the invitation."); }
    finally { setBusy(false); }
  };
  const removeMember = async (member: Member) => {
    if (!window.confirm(`Remove ${member.profile?.full_name || member.email || "this team member"} from the team? Their access will remain blocked and they will disappear from this roster. Historical records will be kept.`)) return;
    setBusy(true); setMessage("");
    try {
      await post({ action: "remove_member", membershipId: member.id });
      if (editing?.id === member.id) setEditing(null);
      await load(); setMessage("Team member removed from the roster.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not remove the team member."); }
    finally { setBusy(false); }
  };
  const saveAccess = async (event: React.FormEvent) => {
    event.preventDefault(); if (!editing) return;
    setBusy(true); setMessage("");
    try { await post({ action: "set_access", membershipId: editing.id, role: editRole, status: editStatus, projectIds: editProjects });
      setEditing(null); await load(); setMessage("Team access updated."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not update team access."); }
    finally { setBusy(false); }
  };
  const saveResponsibilities = async (event: React.FormEvent) => {
    event.preventDefault(); if (!editing || !responsibilityProjectId) return;
    setBusy(true); setMessage("");
    try {
      await post({ action: "set_project_responsibilities", projectId: responsibilityProjectId,
        membershipId: editing.id, responsibilities: editResponsibilities, expectedResponsibilities });
      setEditing(null); await load(); setMessage("Project responsibilities updated.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update project responsibilities."); }
    finally { setBusy(false); }
  };

  const projectPicker = (values: string[], setValues: (value: string[]) => void) => <div className="project-list" role="group" aria-label="Project access">
    {projects.length === 0 && <p>Create a project before assigning a project based role.</p>}
    {projects.map((project) => <label key={project.id}><input type="checkbox" checked={values.includes(project.id)} onChange={() => toggle(project.id, values, setValues)} />{project.title} · {project.location}</label>)}
  </div>;

  return <WorkspaceShell roleTitle="Super Admin" userName="UrbanCode" userSubtitle="Team access" links={adminNavLinks}
    badgeLabel="Access Control" headerTitle="Team & Permissions" headerSubtitle="Invite people, assign roles and projects, and suspend access when needed."
    actions={<Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={loading}>Refresh</Button>}>
    {message && <p role="status" style={{ padding: 12, background: "#f5e8eb", borderRadius: 5, marginBottom: 16 }}>{message}</p>}
    {!loading && !team.removalReady && <p role="status" style={{ padding: 12, background: "#fff4de", borderRadius: 5, marginBottom: 16 }}>Team removal is not available yet. Run database migration 202612110031_remove_team_member.sql, then refresh this page.</p>}
    {inviteLink && <Card style={{ marginBottom: 20 }}><strong style={{ color: "var(--uc-navy)" }}>Invitation link</strong><p style={{ overflowWrap: "anywhere" }}>{inviteLink}</p>
      <Button type="button" variant="primary" size="sm" onClick={() => void navigator.clipboard.writeText(inviteLink)}>Copy link</Button></Card>}
    <Layout>
      <Card><h2>Invite a person</h2><p>Links expire after seven days. The recipient must sign in with a verified matching email.</p>
        <form onSubmit={invite}><label htmlFor="team-email">Email</label><input id="team-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <label htmlFor="team-role">Role</label><select id="team-role" value={role} onChange={(event) => setRole(event.target.value as Role)}>{roles.map((item) => <option key={item} value={item}>{label(item)}</option>)}</select>
          <label>Projects</label>{projectPicker(selectedProjects, setSelectedProjects)}
          <Button type="submit" variant="primary" size="md" disabled={busy || (role !== "super_admin" && role !== "project_manager" && selectedProjects.length === 0)}>Create invitation</Button>
        </form></Card>
      <div>
        <Card className="section"><h2>Current team</h2>{loading && <p>Loading team…</p>}{!loading && team.members.length === 0 && <p>No members found.</p>}
          {team.members.map((member) => <div className="row" key={member.id}><div><strong>{member.profile?.full_name || member.email || "Unnamed team member"}</strong>{member.email && member.profile?.full_name && <small>{member.email}</small>}<small>{label(member.role)} · {label(member.status)} · {member.projects.length} project{member.projects.length === 1 ? "" : "s"}</small></div>
            <div className="actions"><Button type="button" variant="outline" size="sm" onClick={() => {
              setEditing(member); setEditRole(member.role); setEditStatus(member.status === "suspended" ? "suspended" : "active");
              setEditProjects(member.projects.map((project) => project.project_id));
              const firstProject = member.projects.find((project) => project.access_kind === "employee")?.project_id || "";
              setResponsibilityProjectId(firstProject);
              const current = member.responsibilities.filter((item) => item.project_id === firstProject).map((item) => item.responsibility);
              setEditResponsibilities(current); setExpectedResponsibilities(current);
            }}>Edit access</Button>{member.status === "suspended" && team.removalReady && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void removeMember(member)}>Remove from team</Button>}</div></div>)}
        </Card>
        {editing && <Card className="section"><h2>Edit access</h2><p>{editing.profile?.full_name || editing.email || "Team member"}</p>
          <form onSubmit={saveAccess}><label htmlFor="edit-role">Role</label><select id="edit-role" value={editRole} onChange={(event) => setEditRole(event.target.value as Role)}>{roles.map((item) => <option key={item} value={item}>{label(item)}</option>)}</select>
            <label htmlFor="edit-status">Status</label><select id="edit-status" value={editStatus} onChange={(event) => setEditStatus(event.target.value as "active" | "suspended")}><option value="active">Active</option><option value="suspended">Suspended</option></select>
            <label>Projects</label>{projectPicker(editProjects, setEditProjects)}<div className="actions"><Button type="submit" variant="primary" size="sm" disabled={busy}>Save access</Button><Button type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>Cancel</Button></div></form>
          {editing.status === "active" && editing.projects.some((project) => project.access_kind === "employee") && <form onSubmit={saveResponsibilities} style={{ marginTop: 22, paddingTop: 18, borderTop: "1px solid var(--uc-line)" }}>
            <h3 style={{ color: "var(--uc-navy)", fontSize: 15 }}>Project responsibilities</h3>
            <p>A person can hold several responsibilities on a project without changing their main role. Save project access above before assigning new responsibilities.</p>
            <label htmlFor="responsibility-project">Project</label>
            <select id="responsibility-project" value={responsibilityProjectId} onChange={(event) => {
              const id = event.target.value; setResponsibilityProjectId(id);
              const current = editing.responsibilities.filter((item) => item.project_id === id).map((item) => item.responsibility);
              setEditResponsibilities(current); setExpectedResponsibilities(current);
            }}>{editing.projects.filter((project) => project.access_kind === "employee").map((assigned) => {
              const project = projects.find((item) => item.id === assigned.project_id);
              return <option key={assigned.project_id} value={assigned.project_id}>{project?.title || assigned.project_id}</option>;
            })}</select>
            <div className="project-list" role="group" aria-label="Responsibilities">
              {responsibilities.map((item) => <label key={item}><input type="checkbox" checked={editResponsibilities.includes(item)} onChange={() =>
                setEditResponsibilities((current) => current.includes(item) ? current.filter((value) => value !== item) : [...current, item])} />{label(item)}</label>)}
            </div>
            <Button type="submit" variant="primary" size="sm" disabled={busy || !responsibilityProjectId}>Save responsibilities</Button>
          </form>}
        </Card>}
        <Card><h2>Pending invitations</h2>{team.invitations.filter((item) => !item.accepted_at && !item.revoked_at && new Date(item.expires_at) > new Date()).length === 0 && <p>No pending invitations.</p>}
          {team.invitations.filter((item) => !item.accepted_at && !item.revoked_at && new Date(item.expires_at) > new Date()).map((item) => <div className="row" key={item.id}><div><strong>{item.email}</strong><small>{label(item.role)} · expires {new Date(item.expires_at).toLocaleDateString("en-NG")}</small></div><Button type="button" variant="outline" size="sm" onClick={() => void revoke(item.id)} disabled={busy}>Revoke</Button></div>)}
        </Card>
        <Card style={{ marginTop: 20 }}><h2>Accepted invitations</h2>{!team.invitations.some((item) => item.accepted_at) && <p>No accepted invitations yet.</p>}
          {team.invitations.filter((item) => item.accepted_at).map((item) => <div className="row" key={item.id}><div><strong>{item.email}</strong><small>{label(item.role)} · accepted {new Date(item.accepted_at!).toLocaleDateString("en-NG")}</small></div></div>)}
        </Card>
      </div>
    </Layout>
  </WorkspaceShell>;
}
