"use client";

import { useState } from "react";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Pill, Button, Card } from "@/components";
import { adminNavLinks } from "./Overview";
import { useApp } from "@/hooks/Context/AppContext";
import type { UserRole } from "@/types";

const PermissionGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-top: 14px;
  padding: 16px;
  background: #f8fafc;
  border-radius: var(--r-xs);
  border: 1px solid var(--uc-line);

  label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11px;
    color: var(--uc-ink);
    cursor: pointer;

    input {
      accent-color: var(--uc-wine);
      width: 15px;
      height: 15px;
    }
  }

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
`;

const SuccessBanner = styled.div`
  background: var(--uc-green-bg);
  border: 1px solid var(--uc-green);
  border-radius: var(--r-xs);
  padding: 16px;
  margin-bottom: 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;

  b {
    color: var(--uc-green);
    font-size: 13px;
    display: block;
  }

  p {
    font-size: 11px;
    color: var(--uc-ink);
    margin-top: 2px;
  }
`;

export default function TeamPermissions() {
  const { staff, projects, addStaff, copyLink, getInviteUrl, copiedUrl } = useApp();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [roleTitle, setRoleTitle] = useState("Site Engineer / Site Manager");
  const [assignedProject, setAssignedProject] = useState(projects[0]?.title || "All Projects");
  const [grantAll, setGrantAll] = useState(false);
  const [selectedPerms, setSelectedPerms] = useState<Record<string, boolean>>({
    site_logs: true,
    inventory: true,
    drawings: false,
    boq: false,
    client_gate: false,
    client_chat: false,
  });

  const [lastStaffInvited, setLastStaffInvited] = useState<{
    name: string;
    role: string;
    link: string;
  } | null>(null);

  const handleToggleAll = (checked: boolean) => {
    setGrantAll(checked);
    setSelectedPerms({
      site_logs: checked,
      inventory: checked,
      drawings: checked,
      boq: checked,
      client_gate: checked,
      client_chat: checked,
    });
  };

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      alert("Please enter the employee's name and email.");
      return;
    }

    const created = addStaff({
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim() || "0800 000 0000",
      role: (roleTitle.toLowerCase().includes("store")
        ? "storekeeper"
        : roleTitle.toLowerCase().includes("architect")
        ? "architect"
        : roleTitle.toLowerCase().includes("surveyor")
        ? "qs"
        : "site_engineer") as UserRole,
      roleTitle,
      assignedProjects: [assignedProject],
      permissions: grantAll
        ? ["all_access"]
        : Object.keys(selectedPerms).filter((k) => selectedPerms[k]),
      status: "invited",
    });

    const inviteLink = getInviteUrl(created.id);
    setLastStaffInvited({
      name: created.name,
      role: created.roleTitle,
      link: inviteLink,
    });

    // Reset inputs
    setName("");
    setEmail("");
    setPhone("");
  };

  return (
    <WorkspaceShell
      roleTitle="Executive CEO"
      userName="Arc. Amina Yusuf"
      userSubtitle="Full System Authority"
      links={adminNavLinks}
      badgeLabel="Access Control (RBAC)"
      headerTitle="Team Directory & Granular Permissions"
      headerSubtitle="Add any employee, assign project roles, or grant multiple/all duties with a generated magic invite link."
    >
      {/* SUCCESS CONFIRMATION BANNER */}
      {lastStaffInvited && (
        <SuccessBanner>
          <div>
            <b>✓ Onboarding Link Generated for {lastStaffInvited.name} ({lastStaffInvited.role})!</b>
            <p>
              When this staff member logs in with this link, they will only have access to the granted scopes:{" "}
              <code style={{ background: "#fff", padding: "2px 6px", borderRadius: "3px" }}>
                {lastStaffInvited.link}
              </code>
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => copyLink(lastStaffInvited.link, "Staff Invite Link")}
          >
            {copiedUrl === lastStaffInvited.link ? "✓ Copied to Clipboard!" : "📋 Copy Invite Link"}
          </Button>
        </SuccessBanner>
      )}

      {/* ADD EMPLOYEE & PERMISSIONS COMPOSER */}
      <Card style={{ marginBottom: "28px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ fontSize: "16px" }}>Add New Staff Member & Configure Access</h3>
          <Pill tone="wine">CEO Authority</Pill>
        </div>
        <p style={{ fontSize: "11px", color: "var(--uc-grey)", marginTop: "2px" }}>
          You can grant single duties or check &quot;Grant All Permissions&quot; if this staff member oversees multiple scopes.
        </p>

        <form onSubmit={handleInvite}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", marginTop: "16px" }}>
            <div>
              <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                Full Name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Engr. Usman Bello"
                style={{ width: "100%", padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
              />
            </div>
            <div>
              <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                Email Address
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="usman.bello@urbancode.ng"
                style={{ width: "100%", padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
              />
            </div>
            <div>
              <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                Phone Number
              </label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0803 111 2222"
                style={{ width: "100%", padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
              />
            </div>
            <div>
              <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                Primary Role Title
              </label>
              <select
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                style={{ width: "100%", padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
              >
                <option>Site Engineer / Site Manager</option>
                <option>Storekeeper / Materials Clerk</option>
                <option>Quantity Surveyor (QS)</option>
                <option>Architect / Design Coordinator</option>
                <option>Structural Engineer</option>
                <option>Project Director (Multi-Role)</option>
              </select>
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                Assign Initial Project
              </label>
              <select
                value={assignedProject}
                onChange={(e) => setAssignedProject(e.target.value)}
                style={{ width: "100%", padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
              >
                <option value="All Projects">All Projects (National Roaming)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.title}>
                    {p.title} ({p.location})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* PERMISSION CHECKBOXES */}
          <div style={{ marginTop: "18px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)" }}>
                Select Exact Granted Capabilities:
              </strong>
              <label style={{ fontSize: "11px", color: "var(--uc-wine)", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: "6px" }}>
                <input
                  type="checkbox"
                  checked={grantAll}
                  onChange={(e) => handleToggleAll(e.target.checked)}
                  style={{ width: "15px", height: "15px", accentColor: "var(--uc-wine)" }}
                />
                ★ Grant All Permissions (Full Access)
              </label>
            </div>

            <PermissionGrid>
              <label>
                <input
                  type="checkbox"
                  checked={selectedPerms.site_logs}
                  onChange={(e) => setSelectedPerms((p) => ({ ...p, site_logs: e.target.checked }))}
                />
                Upload Site Daily Logs & Progress Photos
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={selectedPerms.inventory}
                  onChange={(e) => setSelectedPerms((p) => ({ ...p, inventory: e.target.checked }))}
                />
                Manage Material Inventory (Stock In/Out & Waybills)
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={selectedPerms.drawings}
                  onChange={(e) => setSelectedPerms((p) => ({ ...p, drawings: e.target.checked }))}
                />
                Upload & Revise Architectural/Structural Drawings
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={selectedPerms.boq}
                  onChange={(e) => setSelectedPerms((p) => ({ ...p, boq: e.target.checked }))}
                />
                View & Edit BOQ, Valuations & Material Costs
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={selectedPerms.client_gate}
                  onChange={(e) => setSelectedPerms((p) => ({ ...p, client_gate: e.target.checked }))}
                />
                Client Approval Gatekeeper (Publish to Client Portal)
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={selectedPerms.client_chat}
                  onChange={(e) => setSelectedPerms((p) => ({ ...p, client_chat: e.target.checked }))}
                />
                Direct Instant Chat with Project Clients
              </label>
            </PermissionGrid>
          </div>

          <div style={{ marginTop: "18px" }}>
            <Button variant="primary" size="md" type="submit">
              Generate Magic Invite Link for Staff Member
            </Button>
          </div>
        </form>
      </Card>

      {/* ACTIVE TEAM DIRECTORY */}
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
          <div>
            <h3 style={{ fontSize: "16px" }}>Registered Team Members & Active Roles</h3>
            <span style={{ fontSize: "11px", color: "var(--uc-grey)" }}>
              {staff.length} Active Staff Across UrbanCode Sites
            </span>
          </div>
          <Pill tone="green">Live Real-time State</Pill>
        </div>

        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px" }}>
          <thead>
            <tr style={{ background: "#fafafa" }}>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Staff Member</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Role Title</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Assigned Projects</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Permissions Granted</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Status</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Onboarding Link</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((s) => {
              const inviteLink = getInviteUrl(s.id);
              const isCopied = copiedUrl === inviteLink;

              return (
                <tr key={s.id} style={{ borderBottom: "1px solid var(--uc-line)" }}>
                  <td style={{ padding: "10px" }}>
                    <strong>{s.name}</strong>
                    <div style={{ fontSize: "9px", color: "var(--uc-grey)" }}>{s.email}</div>
                  </td>
                  <td>{s.roleTitle}</td>
                  <td>{s.assignedProjects.join(", ")}</td>
                  <td>
                    <Pill tone={s.permissions.includes("all_access") ? "navy" : "blue"}>
                      {s.permissions.includes("all_access") ? "★ All Permissions" : `${s.permissions.length} Scopes`}
                    </Pill>
                  </td>
                  <td>
                    <Pill tone={s.status === "active" ? "green" : "amber"}>{s.status}</Pill>
                  </td>
                  <td>
                    <Button
                      variant={isCopied ? "primary" : "outline"}
                      size="sm"
                      onClick={() => copyLink(inviteLink, "Staff Onboarding Link")}
                    >
                      {isCopied ? "✓ Link Copied!" : "📋 Copy Link"}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </WorkspaceShell>
  );
}
