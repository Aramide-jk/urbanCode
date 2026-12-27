"use client";

import { useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import styled from "styled-components";
import Link from "next/link";
import { useApp } from "@/hooks/Context/AppContext";
import { Logo, Button, Pill, Card } from "@/components";

const Container = styled.div`
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--uc-cream);
`;

const Header = styled.header`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 32px;
  background: var(--uc-paper);
  border-bottom: 1px solid var(--uc-line);
`;

const ContentWrap = styled.main`
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
`;

const InviteCard = styled(Card)`
  max-width: 580px;
  width: 100%;
  padding: 36px 32px;
  background: var(--uc-paper);
  border: 2px solid var(--uc-line);
  box-shadow: 0 10px 30px rgba(16, 38, 63, 0.06);
`;

const InfoRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--uc-line);
  font-size: 12px;

  span:first-child {
    color: var(--uc-grey);
    text-transform: uppercase;
    font-size: 10px;
    letter-spacing: 0.08em;
  }

  span:last-child,
  strong {
    color: var(--uc-navy);
    font-weight: 600;
  }
`;

const ScopeTagList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
`;

export default function InviteWrapper() {
  const params = useParams();
  const router = useRouter();
  const token = (params?.token as string) || "";
  const { projects, staff } = useApp();

  // Determine if this is a Client Invite or a Staff Invite
  const clientProject = useMemo(() => {
    return projects.find(
      (p) =>
        p.clientPortalToken === token ||
        p.id === token ||
        (token.startsWith("cl-") && (p.clientPortalToken || "").includes(token.replace("cl-", "")))
    ) || (token.startsWith("cl-") ? projects[0] : null);
  }, [projects, token]);

  const staffMember = useMemo(() => {
    return staff.find(
      (s) => s.id === token || (token.startsWith("staff-") && s.id.includes(token))
    ) || (token.startsWith("staff-") ? staff[0] : null);
  }, [staff, token]);

  const isClient = Boolean(clientProject && !token.startsWith("staff-"));
  const isStaff = Boolean(staffMember || token.startsWith("staff-"));

  return (
    <Container>
      <Header>
        <Logo />
        <Link href="/">
          <Button variant="outline" size="sm">
            ← UrbanCode Home
          </Button>
        </Link>
      </Header>

      <ContentWrap>
        {isClient && clientProject ? (
          <InviteCard>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <Pill tone="wine">Client Portal Invitation</Pill>
              <span style={{ fontSize: "10px", color: "var(--uc-grey)" }}>Ref: {token}</span>
            </div>

            <h2 style={{ fontSize: "22px", color: "var(--uc-navy)", marginBottom: "6px" }}>
              Welcome, {clientProject.clientName || "Valued Client"}
            </h2>
            <p style={{ fontSize: "12px", color: "var(--uc-ink)", lineHeight: "1.6", marginBottom: "20px" }}>
              UrbanCode has granted you private client access to monitor your project&apos;s live construction progress, review certified site photos, access architectural documents, and communicate with the project team.
            </p>

            <div style={{ background: "#f8fafc", padding: "16px", borderRadius: "var(--r-xs)", border: "1px solid #e2e8f0", marginBottom: "24px" }}>
              <InfoRow>
                <span>Project Name</span>
                <strong>{clientProject.title}</strong>
              </InfoRow>
              <InfoRow>
                <span>Site Location</span>
                <span>{clientProject.location}</span>
              </InfoRow>
              <InfoRow>
                <span>Current Phase</span>
                <Pill tone="amber">{clientProject.statusLabel || clientProject.currentPhase}</Pill>
              </InfoRow>
              <InfoRow>
                <span>Assigned Specialists</span>
                <span>{(clientProject.assignedTeam || ["UrbanCode Build Team"]).join(", ")}</span>
              </InfoRow>
            </div>

            <Button
              variant="primary"
              size="lg"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={() => router.push("/client/dashboard")}
            >
              Enter Client Portal →
            </Button>
          </InviteCard>
        ) : isStaff && (staffMember || staff[0]) ? (
          (() => {
            const currentStaff = staffMember || staff[0];
            const targetWorkspace = currentStaff.role.includes("store")
              ? "/ops/inventory"
              : currentStaff.role.includes("architect")
              ? "/ops/drawings"
              : currentStaff.role.includes("qs")
              ? "/ops/qs-valuations"
              : "/ops/site-diary";

            return (
              <InviteCard>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                  <Pill tone="navy">Team Onboarding Link</Pill>
                  <Pill tone="green">Access Configured</Pill>
                </div>

                <h2 style={{ fontSize: "22px", color: "var(--uc-navy)", marginBottom: "6px" }}>
                  Welcome, {currentStaff.name}
                </h2>
                <div style={{ fontSize: "13px", color: "var(--uc-wine)", fontWeight: 700, marginBottom: "12px" }}>
                  {currentStaff.roleTitle}
                </div>
                <p style={{ fontSize: "12px", color: "var(--uc-ink)", lineHeight: "1.6", marginBottom: "20px" }}>
                  Executive leadership has provisioned your UrbanCode workspace credentials and granted operational access to your assigned projects.
                </p>

                <div style={{ background: "#f8fafc", padding: "16px", borderRadius: "var(--r-xs)", border: "1px solid #e2e8f0", marginBottom: "24px" }}>
                  <InfoRow>
                    <span>Official Email</span>
                    <span>{currentStaff.email}</span>
                  </InfoRow>
                  <InfoRow>
                    <span>Assigned Site/Project</span>
                    <strong>{currentStaff.assignedProjects.join(", ")}</strong>
                  </InfoRow>
                  <div style={{ marginTop: "12px" }}>
                    <span style={{ color: "var(--uc-grey)", textTransform: "uppercase", fontSize: "10px", letterSpacing: "0.08em" }}>
                      Granted Permissions
                    </span>
                    <ScopeTagList>
                      {currentStaff.permissions.map((p, i) => (
                        <Pill key={i} tone={p === "all_access" ? "wine" : "blue"}>
                          {p === "all_access" ? "★ Full System Access" : p.replace("_", " ")}
                        </Pill>
                      ))}
                    </ScopeTagList>
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="lg"
                  style={{ width: "100%", justifyContent: "center" }}
                  onClick={() => router.push(targetWorkspace)}
                >
                  Accept & Open Your Workspace ({currentStaff.roleTitle}) →
                </Button>
              </InviteCard>
            );
          })()
        ) : (
          <InviteCard>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <Pill tone="wine">Secure Access Gateway</Pill>
            </div>

            <h2 style={{ fontSize: "22px", color: "var(--uc-navy)", marginBottom: "6px" }}>
              UrbanCode Access Link
            </h2>
            <p style={{ fontSize: "12px", color: "var(--uc-ink)", lineHeight: "1.6", marginBottom: "24px" }}>
              Choose your role below to simulate opening this invite link:
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <Link href="/client/dashboard" style={{ textDecoration: "none" }}>
                <Button variant="primary" size="md" style={{ width: "100%", justifyContent: "center" }}>
                  👤 Open as Client (Client Dashboard)
                </Button>
              </Link>
              <Link href="/ops/site-diary" style={{ textDecoration: "none" }}>
                <Button variant="outline" size="md" style={{ width: "100%", justifyContent: "center" }}>
                  👷 Open as Site Specialist (Site Diary)
                </Button>
              </Link>
              <Link href="/ops/inventory" style={{ textDecoration: "none" }}>
                <Button variant="outline" size="md" style={{ width: "100%", justifyContent: "center" }}>
                  📦 Open as Storekeeper (Materials Ledger)
                </Button>
              </Link>
              <Link href="/admin/overview" style={{ textDecoration: "none" }}>
                <Button variant="navy" size="md" style={{ width: "100%", justifyContent: "center" }}>
                  🏛️ Open as Super Admin (CEO Hub)
                </Button>
              </Link>
            </div>
          </InviteCard>
        )}
      </ContentWrap>
    </Container>
  );
}
