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

export default function SiteDiary() {
  return (
    <WorkspaceShell
      roleTitle="Site Engineer"
      userName="Engr. Farouk Sani"
      userSubtitle="Hillview Residence, Kaduna"
      links={opsNavLinks}
      badgeLabel="Site Supervision"
      headerTitle="Daily Site Diary & Progress Upload"
      headerSubtitle="Date: November 19, 2026 · Weather: Clear / Sunny 31°C · Site: Hillview Residence"
      actions={
        <Button
          variant="primary"
          size="sm"
          onClick={() => alert("✓ Daily site report submitted to Super Admin for approval gate review!")}
        >
          Submit Daily Report to CEO
        </Button>
      }
    >
      {/* WORKFORCE HEADCOUNT TODAY */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "12px", marginBottom: "24px" }}>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Masons on Site</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-navy)", display: "block" }}>6 Masons</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-green)", fontWeight: 600 }}>Laying 9&quot; perimeter blocks</span>
        </div>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Carpenters</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-navy)", display: "block" }}>4 Carpenters</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-green)", fontWeight: 600 }}>Column shuttering</span>
        </div>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Steel Fixers</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-navy)", display: "block" }}>3 Fixers</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-green)", fontWeight: 600 }}>Bending 10mm stirrups</span>
        </div>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>General Labor</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-navy)", display: "block" }}>8 Laborers</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-grey)" }}>Batching & handling</span>
        </div>
      </div>

      {/* DAILY WORK DETAILS FORM */}
      <Card style={{ marginBottom: "24px" }}>
        <h3 style={{ fontSize: "16px", marginBottom: "14px" }}>Daily Construction Log & Observations</h3>

        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div>
            <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
              Tasks Completed Today
            </label>
            <textarea
              defaultValue="Finished erecting formwork for 12 columns on Grid Lines A-D. Applied mold release oil. Tied 10mm stirrups at 150mm centers with 16mm main longitudinal bars. Checked plumb alignment with total station."
              style={{ width: "100%", padding: "10px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px", minHeight: "80px" }}
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
            <div>
              <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                Site Challenges / Delays
              </label>
              <input
                defaultValue="Public power outage from 10:00am to 2:00pm. Site diesel generator ran 4 hours."
                style={{ width: "100%", padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
              />
            </div>

            <div>
              <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                Safety & Slump Observations
              </label>
              <input
                defaultValue="All personnel wearing PPE helmets and safety boots. Concrete slump test verified at 75mm."
                style={{ width: "100%", padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
              />
            </div>
          </div>

          <div>
            <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
              Upload Site Photographs for CEO & Client Review
            </label>
            <div
              style={{
                border: "2px dashed var(--uc-line)",
                padding: "24px",
                textAlign: "center",
                fontSize: "11px",
                color: "var(--uc-grey)",
                background: "#fafafa",
                borderRadius: "var(--r-xs)",
                cursor: "pointer",
              }}
            >
              📸 Drop high-resolution site photos here from camera or mobile (ImageKit auto-optimizes for mobile bandwidth)
            </div>
          </div>
        </div>
      </Card>
    </WorkspaceShell>
  );
}
