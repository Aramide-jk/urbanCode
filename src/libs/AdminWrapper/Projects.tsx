"use client";

import { useState } from "react";
import Link from "next/link";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Pill, Button, Card } from "@/components";
import { adminNavLinks } from "./Overview";
import { useApp } from "@/hooks/Context/AppContext";
import type { IProject, ProjectCategory } from "@/types";

const FormSection = styled.div`
  background: var(--uc-paper);
  border: 2px solid var(--uc-line);
  border-radius: var(--r-sm);
  padding: 24px;
  margin-bottom: 28px;
`;

const FormGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-top: 14px;

  .field {
    display: flex;
    flex-direction: column;
    gap: 4px;

    &.full {
      grid-column: 1 / -1;
    }

    label {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--uc-navy);
      font-weight: 700;
    }

    input,
    select,
    textarea {
      padding: 9px 12px;
      border: 1px solid var(--uc-line);
      border-radius: var(--r-xs);
      font-size: 12px;
      background: #ffffff;
    }

    textarea {
      min-height: 70px;
      resize: vertical;
    }
  }

  @media (max-width: 680px) {
    grid-template-columns: 1fr;
  }
`;

const SubBox = styled.div`
  padding: 16px;
  background: #f8fafc;
  border: 1px solid #e1e7ee;
  border-radius: var(--r-xs);
  margin-top: 16px;

  .sub-title {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--uc-navy);
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }
`;

const TeamCheckboxGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  margin-top: 10px;

  label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11px;
    color: var(--uc-ink);
    background: #ffffff;
    padding: 8px 10px;
    border: 1px solid var(--uc-line);
    border-radius: var(--r-xs);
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

export default function AdminProjects() {
  const { projects, staff, addProject, copyLink, getInviteUrl, copiedUrl } = useApp();

  // Create Project Form State
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ProjectCategory>("Residential");
  const [location, setLocation] = useState("Kaduna, Nigeria");
  const [year, setYear] = useState("2026");
  const [budget, setBudget] = useState("₦85,000,000");
  const [contractRef, setContractRef] = useState("UC/KD/2026-09");
  const [services, setServices] = useState("Architecture + Turnkey Build");

  // Client Details
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("");

  // Team Assignment State
  const [selectedStaffNames, setSelectedStaffNames] = useState<string[]>([
    "Engr. Farouk Sani (Site Manager)",
    "Aliyu Garba (Storekeeper)",
  ]);

  // Last Created Notice
  const [lastCreated, setLastCreated] = useState<{ title: string; link: string } | null>(null);

  const toggleStaffMember = (staffLabel: string) => {
    setSelectedStaffNames((prev) =>
      prev.includes(staffLabel) ? prev.filter((s) => s !== staffLabel) : [...prev, staffLabel]
    );
  };

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      alert("Please enter a Project Title.");
      return;
    }

    const created = addProject({
      title: title.trim(),
      category,
      location,
      year,
      budget,
      contractRef,
      servicesDelivered: services,
      clientName: clientName.trim() || "Private Client",
      clientEmail: clientEmail.trim(),
      clientPhone: clientPhone.trim(),
      assignedTeam: selectedStaffNames.length > 0 ? selectedStaffNames : ["Arc. Amina Yusuf (CEO)"],
      status: "in_construction",
      statusLabel: "Setting Out & Substructure",
      currentPhase: "Foundation & Earthworks",
      completionPercentage: 8,
    });

    const clientInviteUrl = getInviteUrl(created.clientPortalToken || created.id);
    setLastCreated({ title: created.title, link: clientInviteUrl });

    // Reset Form
    setTitle("");
    setClientName("");
    setClientEmail("");
    setClientPhone("");
    setShowForm(false);
  };

  return (
    <WorkspaceShell
      roleTitle="Executive CEO"
      userName="Arc. Amina Yusuf"
      userSubtitle="Full System Authority"
      links={adminNavLinks}
      badgeLabel="Master Registry"
      headerTitle="All Company Projects & Client Links"
      headerSubtitle="Create new projects, attach clients and assigned staff teams, and generate secure client portal access links."
      actions={
        <Button variant="primary" size="sm" onClick={() => setShowForm(!showForm)}>
          {showForm ? "✕ Close Form" : "+ Create New Project"}
        </Button>
      }
    >
      {/* SUCCESS CONFIRMATION BANNER */}
      {lastCreated && (
        <SuccessBanner>
          <div>
            <b>✓ Project &quot;{lastCreated.title}&quot; Successfully Created!</b>
            <p>
              Client assigned and portal access generated:{" "}
              <code style={{ background: "#fff", padding: "2px 6px", borderRadius: "3px" }}>
                {lastCreated.link}
              </code>
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => copyLink(lastCreated.link, "Client Portal Link")}
          >
            {copiedUrl === lastCreated.link ? "✓ Copied to Clipboard!" : "📋 Copy Client Link"}
          </Button>
        </SuccessBanner>
      )}

      {/* CREATE NEW PROJECT COMPOSER */}
      {showForm && (
        <FormSection>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ fontSize: "16px" }}>Compose New Construction Project</h3>
            <Pill tone="wine">CEO Authority</Pill>
          </div>
          <p style={{ fontSize: "11px", color: "var(--uc-grey)", marginTop: "2px" }}>
            Attach the client and multi-select team specialists who will work on this build.
          </p>

          <form onSubmit={handleCreateProject}>
            <FormGrid>
              <div className="field">
                <label>Project Title / Name</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Asokoro Hills Villa or Kano Logistics Depot"
                />
              </div>

              <div className="field">
                <label>Typology / Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value as ProjectCategory)}>
                  <option value="Residential">Residential</option>
                  <option value="Commercial">Commercial</option>
                  <option value="Healthcare">Healthcare / Institutional</option>
                  <option value="Estate">Estate Masterplan</option>
                  <option value="Renovation">Renovation & Expansion</option>
                </select>
              </div>

              <div className="field">
                <label>Site Location (City, State)</label>
                <input
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Kaduna, Abuja, Zaria"
                />
              </div>

              <div className="field">
                <label>Target Delivery Year</label>
                <input value={year} onChange={(e) => setYear(e.target.value)} placeholder="2026" />
              </div>

              <div className="field">
                <label>Contract Budget Ceiling (₦)</label>
                <input value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="e.g. ₦120,000,000" />
              </div>

              <div className="field">
                <label>Contract Reference Code</label>
                <input value={contractRef} onChange={(e) => setContractRef(e.target.value)} placeholder="e.g. UC/ABJ/2026-11" />
              </div>

              <div className="field full">
                <label>Scope of Services Delivered</label>
                <input
                  value={services}
                  onChange={(e) => setServices(e.target.value)}
                  placeholder="e.g. Turnkey: Architectural Design, Structural Engineering & Build"
                />
              </div>
            </FormGrid>

            {/* ATTACH CLIENT SUB-BOX */}
            <SubBox>
              <div className="sub-title">
                <span>👤 1. Attach Client to this Project</span>
                <Pill tone="blue">Generates Client Portal</Pill>
              </div>
              <p style={{ fontSize: "11px", color: "var(--uc-grey)", marginBottom: "12px" }}>
                The client will receive their private link to view approved site photos, track milestones, and chat with you.
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px" }}>
                <div>
                  <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                    Client Full Name
                  </label>
                  <input
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="e.g. Alhaji Dr. Sanusi"
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                    Client Email Address
                  </label>
                  <input
                    type="email"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder="client@domain.com"
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                    Client Phone / WhatsApp
                  </label>
                  <input
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    placeholder="0803 000 0000"
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
                  />
                </div>
              </div>
            </SubBox>

            {/* ATTACH TEAM SUB-BOX */}
            <SubBox>
              <div className="sub-title">
                <span>👥 2. Attach Operational Team to this Project</span>
                <span style={{ fontSize: "10px", color: "var(--uc-wine)" }}>
                  {selectedStaffNames.length} Specialists Selected
                </span>
              </div>
              <p style={{ fontSize: "11px", color: "var(--uc-grey)", marginBottom: "8px" }}>
                Selected staff members will be granted operational access to log site reports, manage inventory, and update drawings for this project:
              </p>

              <TeamCheckboxGrid>
                {staff.map((s) => {
                  const label = `${s.name} (${s.roleTitle})`;
                  const isChecked = selectedStaffNames.includes(label);
                  return (
                    <label key={s.id}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleStaffMember(label)}
                      />
                      <div>
                        <strong>{s.name}</strong>
                        <div style={{ fontSize: "9px", color: "var(--uc-grey)" }}>{s.roleTitle}</div>
                      </div>
                    </label>
                  );
                })}
              </TeamCheckboxGrid>
            </SubBox>

            <div style={{ marginTop: "20px", display: "flex", gap: "10px" }}>
              <Button variant="primary" size="md" type="submit">
                ✓ Create Project & Generate Client Portal Access
              </Button>
              <Button variant="outline" size="md" type="button" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </FormSection>
      )}

      {/* MASTER PROJECTS REGISTRY TABLE */}
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
          <div>
            <h3 style={{ fontSize: "16px" }}>Company Projects Registry</h3>
            <span style={{ fontSize: "11px", color: "var(--uc-grey)" }}>
              {projects.length} Total Projects Tracked Across Nigeria
            </span>
          </div>
          <Pill tone="green">Live Real-time State</Pill>
        </div>

        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px" }}>
          <thead>
            <tr style={{ background: "#fafafa" }}>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>
                Project
              </th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>
                Client Linked
              </th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>
                Assigned Team
              </th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>
                Status & Phase
              </th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>
                Client Portal Access
              </th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => {
              const inviteUrl = getInviteUrl(p.clientPortalToken || "cl-" + p.id);
              const isCopied = copiedUrl === inviteUrl;

              return (
                <tr key={p.id} style={{ borderBottom: "1px solid var(--uc-line)" }}>
                  <td style={{ padding: "12px 10px" }}>
                    <strong>{p.title}</strong>
                    <div style={{ fontSize: "9px", color: "var(--uc-grey)" }}>
                      {p.category} · {p.location}
                    </div>
                  </td>

                  <td>
                    <strong>{p.clientName || "Private Client"}</strong>
                    {p.clientPhone && (
                      <div style={{ fontSize: "9px", color: "var(--uc-grey)" }}>{p.clientPhone}</div>
                    )}
                  </td>

                  <td>
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                      {(p.assignedTeam || ["Arc. Amina Yusuf (CEO)"]).slice(0, 2).map((member, idx) => (
                        <span key={idx} style={{ fontSize: "9px", color: "var(--uc-navy)", fontWeight: 500 }}>
                          • {member}
                        </span>
                      ))}
                      {(p.assignedTeam || []).length > 2 && (
                        <span style={{ fontSize: "8px", color: "var(--uc-wine)", fontWeight: 700 }}>
                          +{(p.assignedTeam || []).length - 2} more staff
                        </span>
                      )}
                    </div>
                  </td>

                  <td>
                    <Pill tone={p.status === "completed" ? "green" : "amber"}>{p.statusLabel}</Pill>
                    <div style={{ fontSize: "9px", color: "var(--uc-grey)", marginTop: "3px" }}>
                      {p.currentPhase || "In Construction"} ({p.completionPercentage || 10}%)
                    </div>
                  </td>

                  <td>
                    <Button
                      variant={isCopied ? "primary" : "outline"}
                      size="sm"
                      onClick={() => copyLink(inviteUrl, "Client Portal Link")}
                    >
                      {isCopied ? "✓ Link Copied!" : "📋 Copy Client Link"}
                    </Button>
                  </td>

                  <td>
                    <Link href="/client/dashboard">
                      <Button variant="navy" size="sm">
                        Open Portal
                      </Button>
                    </Link>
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
