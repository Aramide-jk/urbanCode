"use client";

import Link from "next/link";
import { WorkspaceShell } from "@/layouts";
import { Card } from "@/components";

const opsNavLinks = [
  { label: "Material Ledger & Stock", href: "/ops/inventory", icon: "📦" },
  { label: "Site Daily Diary", href: "/ops/site-diary", icon: "📝" },
  { label: "Architectural Drawings", href: "/ops/drawings", icon: "📐" },
  { label: "QS Valuations & BOQ", href: "/ops/qs-valuations", icon: "📊" },
];

export default function QsValuations() {
  return (
    <WorkspaceShell
      roleTitle="Quantity Surveyor"
      userName="Quantity Surveyor"
      userSubtitle="Project team"
      links={opsNavLinks}
      badgeLabel="Cost Discipline"
      headerTitle="Bills of Quantities & Material Valuations"
      headerSubtitle="Verified valuations will appear here when the BOQ workflow is connected."
    >
      <Card>
        <h2 style={{ marginBottom: 12 }}>No verified valuation data available</h2>
        <p style={{ maxWidth: 680, lineHeight: 1.6 }}>
          This workspace does not yet have a connected bill of quantities or certified valuation register.
          Contact project leadership for the current approved records. No certificate can be generated here.
        </p>
        <p style={{ marginTop: 16 }}><Link href="/ops/inventory">View material inventory</Link></p>
      </Card>
    </WorkspaceShell>
  );
}
