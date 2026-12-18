"use client";

import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Pill, Button, Card } from "@/components";

const opsNavLinks = [
  { label: "Material Ledger & Stock", href: "/ops/inventory", icon: "📦" },
  { label: "Site Daily Diary", href: "/ops/site-diary", icon: "📝" },
  { label: "Architectural Drawings", href: "/ops/drawings", icon: "📐" },
  { label: "QS Valuations & BOQ", href: "/ops/qs-valuations", icon: "📊" },
];

const TableScroll = styled.div`
  width:100%;overflow-x:auto;overscroll-behavior-x:contain;
  table{min-width:700px}
`;

export default function DrawingsRegister() {
  return (
    <WorkspaceShell
      roleTitle="Principal Architect"
      userName="Arc. Amina Yusuf"
      userSubtitle="Design Studio"
      links={opsNavLinks}
      badgeLabel="Design Coordination"
      headerTitle="Master Drawing Register & Revisions"
      headerSubtitle="Track revision sheets (Rev A, B, C) across Architectural, Structural, and MEP disciplines."
      actions={
        <Button variant="primary" size="sm" onClick={() => alert("Upload drawing sheet modal opened.")}>
          + Upload Revised Sheet
        </Button>
      }
    >
      <Card>
        <TableScroll><table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px" }}>
          <thead>
            <tr style={{ background: "#fafafa" }}>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Sheet Number</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Drawing Title</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Discipline</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Revision</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Release Date</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderBottom: "1px solid var(--uc-line)" }}>
              <td style={{ padding: "12px 10px" }}><strong>AR-101</strong></td>
              <td>Ground Floor Setting-Out Plan</td>
              <td>Architecture</td>
              <td><Pill tone="green">Rev C (Approved)</Pill></td>
              <td>Oct 12, 2026</td>
              <td><Button variant="outline" size="sm">View PDF</Button></td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--uc-line)" }}>
              <td style={{ padding: "12px 10px" }}><strong>ST-204</strong></td>
              <td>First Floor Beam & Slab Reinforcement</td>
              <td>Structural</td>
              <td><Pill tone="green">Rev B (Approved)</Pill></td>
              <td>Oct 20, 2026</td>
              <td><Button variant="outline" size="sm">View PDF</Button></td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--uc-line)" }}>
              <td style={{ padding: "12px 10px" }}><strong>MEP-302</strong></td>
              <td>Concealed Plumbing & Electrical Conduit Routes</td>
              <td>Services</td>
              <td><Pill tone="amber">Rev A (Under Review)</Pill></td>
              <td>Nov 04, 2026</td>
              <td><Button variant="outline" size="sm">View PDF</Button></td>
            </tr>
          </tbody>
        </table></TableScroll>
      </Card>
    </WorkspaceShell>
  );
}
