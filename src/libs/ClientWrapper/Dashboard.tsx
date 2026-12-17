"use client";

import Link from "next/link";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Pill, Button, Card } from "@/components";
import { MOCK_MILESTONES, MOCK_SITE_PHOTOS } from "@/constants/mockData";

const TimelineGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 10px;
  margin: 18px 0;

  .node {
    background: var(--uc-paper);
    border: 1px solid var(--uc-line);
    padding: 14px 12px;
    border-radius: var(--r-xs);
    position: relative;

    &.done {
      border-top: 3px solid var(--uc-green);
    }
    &.active {
      border-top: 3px solid var(--uc-wine);
      box-shadow: 0 4px 14px rgba(125, 38, 59, 0.12);
    }
    &.upcoming {
      border-top: 3px solid #dcdfd3;
      opacity: 0.75;
    }

    .tag {
      font-size: 8px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      display: block;
      margin-bottom: 4px;
    }

    &.done .tag {
      color: var(--uc-green);
    }
    &.active .tag {
      color: var(--uc-wine);
    }
    &.upcoming .tag {
      color: var(--uc-grey);
    }

    b {
      font-size: 12px;
      color: var(--uc-navy);
      display: block;
      margin-bottom: 2px;
    }

    small {
      font-size: 9px;
      color: var(--uc-grey);
      line-height: 1.4;
      display: block;
    }
  }

  @media (max-width: 860px) {
    grid-template-columns: 1fr;
  }
`;

const KpiRow = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
  margin-bottom: 24px;

  .kpi {
    background: #fff;
    padding: 18px;
    border-radius: var(--r-xs);
    border: 1px solid var(--uc-line);

    span {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--uc-grey);
      display: block;
      margin-bottom: 4px;
    }

    strong {
      display: block;
      font-family: var(--font-serif);
      font-size: 24px;
      color: var(--uc-navy);
      font-weight: 400;
    }

    .trend {
      font-size: 9px;
      margin-top: 6px;
      display: block;
      color: var(--uc-green);
      font-weight: 600;
    }
  }

  @media (max-width: 768px) {
    grid-template-columns: repeat(2, 1fr);
  }
`;

const clientNavLinks = [
  { label: "Project Dashboard", href: "/client/dashboard", icon: "📊" },
  { label: "Site Photos & Comments", href: "/client/gallery", icon: "📸", badge: "4 New" },
  { label: "Instant Chat with Admin", href: "/client/messages", icon: "💬", badge: "Online" },
  { label: "Documents & RFIs", href: "/client/documents", icon: "📁" },
];

export default function ClientDashboard() {
  const verifiedUpdates = MOCK_SITE_PHOTOS.filter((p) => p.isApprovedForClient);

  return (
    <WorkspaceShell
      roleTitle="Project Owner"
      userName="Alhaji Bello Mohammed"
      userSubtitle="Hillview Residence, Kaduna"
      links={clientNavLinks}
      badgeLabel="Client Portal"
      headerTitle="Hillview Residence, Kaduna"
      headerSubtitle="5-Bedroom Luxury Courtyard Residence · Contract Ref: UC/KD/2026-04"
      actions={
        <div style={{ display: "flex", gap: "10px" }}>
          <Link href="/client/messages">
            <Button variant="primary" size="sm">
              💬 Message Project Team
            </Button>
          </Link>
          <Link href="/client/documents">
            <Button variant="outline" size="sm">
              Request Information
            </Button>
          </Link>
        </div>
      }
    >
      {/* KPIS */}
      <KpiRow>
        <div className="kpi">
          <span>Current Stage</span>
          <strong style={{ color: "var(--uc-wine)" }}>First Floor Slab</strong>
          <span className="trend">● Week 14 of 42 (On Schedule)</span>
        </div>
        <div className="kpi">
          <span>Overall Completion</span>
          <strong>64%</strong>
          <span className="trend">↑ 4% this fortnight</span>
        </div>
        <div className="kpi">
          <span>Curated Site Photos</span>
          <strong>142 Photos</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-grey)" }}>Verified by Super Admin</span>
        </div>
        <div className="kpi">
          <span>Next Milestone</span>
          <strong style={{ fontSize: "18px" }}>Roof Carcass</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-grey)" }}>Target: Dec 12, 2026</span>
        </div>
      </KpiRow>

      {/* TIMELINE */}
      <Card style={{ marginBottom: "24px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ fontSize: "15px" }}>Project Milestone Roadmap</h3>
          <span style={{ fontSize: "10px", color: "var(--uc-grey)" }}>
            Supervised by Engr. Farouk Sani (Resident Lead)
          </span>
        </div>
        <TimelineGrid>
          {MOCK_MILESTONES.map((m) => (
            <div key={m.id} className={`node ${m.status}`}>
              <span className="tag">
                {m.status === "done" ? "✓ Completed" : m.status === "in_progress" ? "▶ In Progress" : "Upcoming"}
              </span>
              <b>{m.title}</b>
              <small>{m.description}</small>
            </div>
          ))}
        </TimelineGrid>
      </Card>

      {/* RECENT VERIFIED SITE UPDATES */}
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
          <h3 style={{ fontSize: "16px" }}>Latest Verified Site Progress (Approved by CEO)</h3>
          <Link href="/client/gallery">
            <Button variant="outline" size="sm">
              View Full Photo Stream
            </Button>
          </Link>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "16px" }}>
          {verifiedUpdates.map((item) => (
            <div
              key={item.id}
              style={{
                border: "1px solid var(--uc-line)",
                borderRadius: "var(--r-xs)",
                overflow: "hidden",
                background: "#fff",
              }}
            >
              <div
                style={{
                  height: "170px",
                  backgroundImage: `url(${item.imageUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  position: "relative",
                }}
              >
                <div style={{ position: "absolute", top: "8px", left: "8px" }}>
                  <Pill tone="green">Approved Update</Pill>
                </div>
              </div>
              <div style={{ padding: "14px" }}>
                <b style={{ fontSize: "13px", color: "var(--uc-navy)", display: "block" }}>
                  {item.title}
                </b>
                <p style={{ fontSize: "11px", color: "var(--uc-grey)", margin: "4px 0 10px", lineHeight: "1.5" }}>
                  {item.description}
                </p>
                <Link href="/client/gallery">
                  <Button variant="outline" size="sm" style={{ width: "100%" }}>
                    💬 View Feedback & Comments ({item.comments.length})
                  </Button>
                </Link>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </WorkspaceShell>
  );
}
