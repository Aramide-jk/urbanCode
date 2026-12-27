"use client";

import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Pill, Button, Card } from "@/components";
import { adminNavLinks } from "./Overview";
import { useApp } from "@/hooks/Context/AppContext";
import { LuClipboardList } from "react-icons/lu";

const GateCard = styled.div<{ $status: string }>`
  background: ${(p) => (p.$status === "internal_only" ? "#FAFAFA" : "#FFFFFF")};
  border: 1px solid var(--uc-line);
  border-left: 4px solid
    ${(p) =>
      p.$status === "approved"
        ? "var(--uc-green)"
        : p.$status === "internal_only"
        ? "var(--uc-grey)"
        : "var(--uc-amber)"};
  border-radius: var(--r-xs);
  padding: 18px;
  margin-bottom: 14px;
  display: grid;
  grid-template-columns: 140px 1fr auto;
  gap: 20px;
  align-items: center;

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
  }
`;

export default function ApprovalGate() {
  const { approvals: cards, setApprovals: setCards } = useApp();

  const handleApprove = (id: string) => {
    setCards((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: "approved" } : c))
    );
  };

  const handleKeepInternal = (id: string) => {
    setCards((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: "internal_only" } : c))
    );
  };

  const handleApproveAll = () => {
    setCards((prev) =>
      prev.map((c) => (c.status === "pending" ? { ...c, status: "approved" } : c))
    );
    alert("✓ All pending site updates approved and published to the Client Portal!");
  };

  return (
    <WorkspaceShell
      roleTitle="Executive CEO"
      userName="Arc. Amina Yusuf"
      userSubtitle="Full System Authority"
      links={adminNavLinks}
      badgeLabel="Curation & Quality Gate"
      headerTitle="Client Visibility Approval Gate"
      headerSubtitle="Raw uploads from Site Engineers and Storekeepers stay internal until the Super Admin approves them for the Client Portal."
      actions={
        <Button variant="primary" size="sm" onClick={handleApproveAll}>
          ✓ Approve All Pending for Client
        </Button>
      }
    >
      <div style={{ marginBottom: "20px" }}>
        <p style={{ fontSize: "12px", color: "var(--uc-grey)" }}>
          Showing raw site uploads queued for CEO review. Click <strong>&quot;Approve for Client&quot;</strong> to make the update visible to the client on their dashboard and gallery feed.
        </p>
      </div>

      {cards.map((c) => (
        <GateCard key={c.id} $status={c.status}>
          <div
            style={{
              height: "95px",
              backgroundImage: c.imageUrl ? `url(${c.imageUrl})` : undefined,
              backgroundSize: "cover",
              backgroundPosition: "center",
              backgroundColor: c.imageUrl ? "transparent" : "#f1eee8",
              borderRadius: "var(--r-xs)",
              filter: c.status === "internal_only" ? "grayscale(0.8)" : "none",
              display: "grid",
              placeItems: "center",
            }}
          >
            {!c.imageUrl && <LuClipboardList size={28} color="#7d263b" aria-label="Daily report" />}
          </div>

          <div>
            <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "4px" }}>
              <Pill
                tone={
                  c.status === "approved"
                    ? "green"
                    : c.status === "internal_only"
                    ? "default"
                    : "amber"
                }
              >
                {c.status === "approved"
                  ? "✓ Live in Client Portal"
                  : c.status === "internal_only"
                  ? "Internal Only"
                  : "Pending CEO Approval"}
              </Pill>
              <span style={{ fontSize: "10px", color: "var(--uc-grey)" }}>
                {c.projectName} · Uploaded by {c.uploadedBy} ({c.role})
              </span>
            </div>

            <b style={{ fontSize: "13px", color: "var(--uc-navy)", display: "block" }}>
              {c.title}
            </b>
            <p style={{ fontSize: "11px", color: "var(--uc-grey)", marginTop: "4px", lineHeight: "1.5" }}>
              {c.description}
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {c.status === "approved" ? (
              <span style={{ fontSize: "11px", color: "var(--uc-green)", fontWeight: 700 }}>
                ✓ Published to Client
              </span>
            ) : (
              <>
                <Button variant="primary" size="sm" onClick={() => handleApprove(c.id)}>
                  Approve for Client
                </Button>
                <Button variant="outline" size="sm" onClick={() => handleKeepInternal(c.id)}>
                  Keep Internal
                </Button>
              </>
            )}
          </div>
        </GateCard>
      ))}
    </WorkspaceShell>
  );
}
