"use client";

import Link from "next/link";
import { WorkspaceShell } from "@/layouts";
import { Pill, Button, Card } from "@/components";

export const adminNavLinks = [
  { section: "Workspace", label: "Executive Overview", href: "/admin/overview" },
  { section: "Management", label: "Company Projects", href: "/admin/projects" },
  { section: "Management", label: "Daily Summaries", href: "/admin/reports" },
  { section: "Management", label: "Client Approvals", href: "/admin/client-approval-gate" },
  { section: "Management", label: "Team & Permissions", href: "/admin/team-permissions" },
  { section: "Management", label: "Project Finance", href: "/admin/finance" },
  { section: "Management", label: "Project Messages", href: "/admin/messages" },
  { section: "Operations", label: "Artisan Wages", href: "/ops/artisans" },
  { section: "Operations", label: "Public Portfolio CMS", href: "/admin/portfolio-cms" },
  { section: "Operations", label: "Material Inventory", href: "/ops/inventory" },
  { section: "Operations", label: "Site Daily Diary", href: "/ops/site-diary" },
  { section: "Operations", label: "Site Issues", href: "/ops/issues" },
  { section: "Operations", label: "Project Documents", href: "/ops/drawings" },
];
export const projectManagerNavLinks = adminNavLinks.filter(link => !["/admin/overview", "/admin/team-permissions", "/admin/portfolio-cms"].includes(link.href));

export default function AdminOverview() {
  return (
    <WorkspaceShell
      roleTitle="Executive CEO"
      userName="Arc. Amina Yusuf"
      userSubtitle="Full System Authority"
      links={adminNavLinks}
      badgeLabel="Executive Command"
      headerTitle="Company Operations Overview"
      headerSubtitle="Real-time status across all active construction sites, pending client approvals, and inventory balances."
      actions={
        <div style={{ display: "flex", gap: "10px" }}>
          <Link href="/admin/team-permissions">
            <Button variant="primary" size="sm">
              + Invite Team Member
            </Button>
          </Link>
          <Link href="/admin/client-approval-gate">
            <Button variant="outline" size="sm">
              Review 5 Pending Updates
            </Button>
          </Link>
        </div>
      }
    >
      {/* KPIS */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "14px", marginBottom: "24px" }}>
        <div style={{ background: "#fff", padding: "18px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-grey)", display: "block", marginBottom: "4px" }}>
            Active Sites Across Nigeria
          </span>
          <strong style={{ fontSize: "24px", color: "var(--uc-navy)", fontFamily: "var(--font-serif)" }}>6 Sites</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-green)", fontWeight: 600, display: "block", marginTop: "6px" }}>
            Kaduna, Abuja, Zaria, Kano
          </span>
        </div>

        <div style={{ background: "#fff", padding: "18px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-grey)", display: "block", marginBottom: "4px" }}>
            Pending Client Approvals
          </span>
          <strong style={{ fontSize: "24px", color: "var(--uc-wine)", fontFamily: "var(--font-serif)" }}>5 Items</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-wine)", fontWeight: 600, display: "block", marginTop: "6px" }}>
            Requires CEO Sign-Off
          </span>
        </div>

        <div style={{ background: "#fff", padding: "18px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-grey)", display: "block", marginBottom: "4px" }}>
            Active Site Workforce Today
          </span>
          <strong style={{ fontSize: "24px", color: "var(--uc-navy)", fontFamily: "var(--font-serif)" }}>42 Workers</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-grey)", display: "block", marginTop: "6px" }}>
            Masons, Carpenters, Fixers
          </span>
        </div>

        <div style={{ background: "#fff", padding: "18px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-grey)", display: "block", marginBottom: "4px" }}>
            Material Low Stock Alerts
          </span>
          <strong style={{ fontSize: "24px", color: "var(--uc-amber)", fontFamily: "var(--font-serif)" }}>2 Alerts</strong>
          <span style={{ fontSize: "9px", color: "var(--uc-amber)", fontWeight: 600, display: "block", marginTop: "6px" }}>
            Granite (Kaduna), Fuel (Zaria)
          </span>
        </div>
      </div>

      {/* ACTIVE SITES TABLE */}
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
          <h3 style={{ fontSize: "16px" }}>Current Active Projects & Client Access</h3>
          <Link href="/admin/portfolio-cms">
            <Button variant="outline" size="sm">
              Public Website CMS →
            </Button>
          </Link>
        </div>

        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px" }}>
          <thead>
            <tr style={{ background: "#fafafa" }}>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Project</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Client Linked</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Site Engineer</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Phase</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Client Portal</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderBottom: "1px solid var(--uc-line)" }}>
              <td style={{ padding: "12px 10px" }}>
                <strong>Hillview Residence</strong>
                <div style={{ fontSize: "9px", color: "var(--uc-grey)" }}>Kaduna</div>
              </td>
              <td>Alhaji Bello Mohammed</td>
              <td>Engr. Farouk Sani</td>
              <td>
                <Pill tone="amber">1st Floor Slab (64%)</Pill>
              </td>
              <td>
                <Pill tone="green">Active</Pill>
              </td>
              <td>
                <Link href="/admin/client-approval-gate">
                  <Button variant="outline" size="sm">
                    Curate Feed
                  </Button>
                </Link>
              </td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--uc-line)" }}>
              <td style={{ padding: "12px 10px" }}>
                <strong>Specialist Care Centre</strong>
                <div style={{ fontSize: "9px", color: "var(--uc-grey)" }}>Abuja</div>
              </td>
              <td>Dr. K. Al-Hassan</td>
              <td>Engr. David O.</td>
              <td>
                <Pill tone="blue">Superstructure (42%)</Pill>
              </td>
              <td>
                <Pill tone="green">Active</Pill>
              </td>
              <td>
                <Button variant="outline" size="sm" onClick={() => alert("Opening feed curator for Specialist Care Centre...")}>
                  Curate Feed
                </Button>
              </td>
            </tr>
          </tbody>
        </table>
      </Card>
    </WorkspaceShell>
  );
}
