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

const KpiGrid = styled.div`
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:24px;
  @media(max-width:900px){grid-template-columns:repeat(2,minmax(0,1fr))}
  @media(max-width:520px){grid-template-columns:1fr}
`;
const TableScroll = styled.div`
  width:100%;overflow-x:auto;overscroll-behavior-x:contain;
  table{min-width:620px}
`;

export default function QsValuations() {
  return (
    <WorkspaceShell
      roleTitle="Quantity Surveyor"
      userName="QS Musa Ibrahim"
      userSubtitle="Cost & Contracts Department"
      links={opsNavLinks}
      badgeLabel="Cost Discipline"
      headerTitle="Bills of Quantities & Material Valuations"
      headerSubtitle="Project: Hillview Residence · Track estimated vs. actual material expenditures and contractor claims."
      actions={
        <Button variant="primary" size="sm" onClick={() => alert("Generate Valuation Certificate modal opened.")}>
          Generate Payment Certificate
        </Button>
      }
    >
      {/* COST KPIS */}
      <KpiGrid>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Total Contract Sum</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-navy)", display: "block" }}>₦148.5M</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-grey)" }}>Fixed Price Turnkey</span>
        </div>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Certified to Date</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-wine)", display: "block" }}>₦92.4M</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-green)", fontWeight: 600 }}>62.2% of Total Budget</span>
        </div>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Material Variance</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-green)", display: "block" }}>+1.4%</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-green)", fontWeight: 600 }}>Within 5% Contingency</span>
        </div>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Retention Held</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-navy)", display: "block" }}>₦7.42M</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-grey)" }}>5% Defect Liability</span>
        </div>
      </KpiGrid>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
          <h3 style={{ fontSize: "16px" }}>Element Cost & Valuation Summary</h3>
        </div>

        <TableScroll><table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px" }}>
          <thead>
            <tr style={{ background: "#fafafa" }}>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Element Description</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>BOQ Estimate</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Actual Spent</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Variance</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Status</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderBottom: "1px solid var(--uc-line)" }}>
              <td style={{ padding: "12px 10px" }}><strong>Substructure & Foundation</strong></td>
              <td>₦28,400,000</td>
              <td>₦27,950,000</td>
              <td><Pill tone="green">-₦450,000 (Savings)</Pill></td>
              <td><Pill tone="green">Completed</Pill></td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--uc-line)" }}>
              <td style={{ padding: "12px 10px" }}><strong>Frame & Upper Slabs</strong></td>
              <td>₦38,200,000</td>
              <td>₦31,100,000</td>
              <td><Pill tone="green">On Budget</Pill></td>
              <td><Pill tone="amber">In Progress</Pill></td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--uc-line)" }}>
              <td style={{ padding: "12px 10px" }}><strong>Roof Carcass & Covering</strong></td>
              <td>₦19,500,000</td>
              <td>₦0</td>
              <td>—</td>
              <td><Pill tone="default">Pending</Pill></td>
            </tr>
          </tbody>
        </table></TableScroll>
      </Card>
    </WorkspaceShell>
  );
}
