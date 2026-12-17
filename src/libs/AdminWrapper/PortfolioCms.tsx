"use client";

import { useState } from "react";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Pill, Button, Card } from "@/components";
import { adminNavLinks } from "./Overview";
import { useApp } from "@/hooks/Context/AppContext";
import type { IProject, ProjectCategory } from "@/types";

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
    }

    textarea {
      min-height: 80px;
      resize: vertical;
    }
  }

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
`;

export default function PortfolioCms() {
  const { projects, addProject } = useApp();
  const [title, setTitle] = useState("Hillview Residence");
  const [category, setCategory] = useState<ProjectCategory>("Residential");
  const [location, setLocation] = useState("Kaduna, Nigeria");
  const [year, setYear] = useState("2026");
  const [services, setServices] = useState("Architecture + Turnkey Build");
  const [description, setDescription] = useState(
    "A climate-responsive private residence organized around deep overhangs and shaded central courtyard gardens."
  );
  const [isFeatured, setIsFeatured] = useState(true);
  const [isPublished, setIsPublished] = useState(true);

  const handlePublish = () => {
    addProject({
      title,
      category,
      location,
      year,
      status: "in_construction",
      statusLabel: "Concept / Build",
      servicesDelivered: services,
      description,
      heroImage: "/urbancode-assets/residence.png",
      galleryImages: ["/urbancode-assets/residence.png"],
      isFeaturedOnHome: isFeatured,
      isPublishedPublic: isPublished,
    });
    alert(
      `✓ Success! "${title}" is now published.\n\n• Live on public site: urbancode.ng/projects\n• Featured on Homepage Hero Grid: ${
        isFeatured ? "YES" : "NO"
      }`
    );
  };

  const handleEditClick = (p: IProject) => {
    setTitle(p.title);
    setCategory(p.category);
    setLocation(p.location);
    setYear(p.year);
    setServices(p.servicesDelivered);
    setDescription(p.description);
    setIsFeatured(p.isFeaturedOnHome);
    setIsPublished(p.isPublishedPublic);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <WorkspaceShell
      roleTitle="Executive CEO"
      userName="Arc. Amina Yusuf"
      userSubtitle="Full System Authority"
      links={adminNavLinks}
      badgeLabel="Brand CMS"
      headerTitle="Public Portfolio CMS (Showcase Manager)"
      headerSubtitle="Curate, update, and publish the architectural projects displayed to the world on the public website (urbancode.ng/projects) and homepage hero showcase."
      actions={
        <div style={{ display: "flex", gap: "8px" }}>
          <a href="/projects" target="_blank">
            <Button variant="outline" size="sm">
              👁️ View Live Public Site
            </Button>
          </a>
        </div>
      }
    >
      {/* CMS STATS */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "12px", marginBottom: "24px" }}>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Total Public Works</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-navy)", display: "block" }}>{projects.length} Works</strong>
        </div>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Featured on Homepage</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-wine)", display: "block" }}>
            {projects.filter((p) => p.isFeaturedOnHome).length} Featured
          </strong>
        </div>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Active Categories</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-navy)", display: "block" }}>5 Typologies</strong>
        </div>
        <div style={{ background: "#fff", padding: "16px", border: "1px solid var(--uc-line)", borderRadius: "var(--r-xs)" }}>
          <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Public Client Inquiries</span>
          <strong style={{ fontSize: "22px", color: "var(--uc-green)", display: "block" }}>38 Inquiries</strong>
        </div>
      </div>

      {/* COMPOSITION STUDIO */}
      <Card style={{ marginBottom: "28px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ fontSize: "16px" }}>Composition Studio: Add or Update Public Project</h3>
          <Pill tone="green">Public SEO & Marketing</Pill>
        </div>
        <p style={{ fontSize: "11px", color: "var(--uc-grey)", marginTop: "3px" }}>
          Changes saved here update immediately across the public website pages without requiring code deployments.
        </p>

        <FormGrid>
          <div className="field">
            <label>Public Project Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Hillview Residence" />
          </div>
          <div className="field">
            <label>Portfolio Typology / Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value as ProjectCategory)}>
              <option value="Residential">Residential</option>
              <option value="Commercial">Commercial</option>
              <option value="Healthcare">Healthcare / Institutional</option>
              <option value="Estate">Estate Masterplan</option>
              <option value="Renovation">Renovations & Adaptive Reuse</option>
              <option value="Interiors">Interior Architecture</option>
            </select>
          </div>
          <div className="field">
            <label>Location (City, State)</label>
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Kaduna, Nigeria" />
          </div>
          <div className="field">
            <label>Year of Completion / Design</label>
            <input value={year} onChange={(e) => setYear(e.target.value)} placeholder="e.g. 2026" />
          </div>
          <div className="field full">
            <label>Services Delivered Tag</label>
            <input value={services} onChange={(e) => setServices(e.target.value)} placeholder="e.g. Architecture + Turnkey Build" />
          </div>
          <div className="field full">
            <label>Architectural Narrative & Climatic Story</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the climatic response, materials, daylighting, and spatial organization..."
            />
          </div>
          <div className="field full">
            <label>Upload High-Resolution 3D Renders & Site Photography</label>
            <div
              style={{
                border: "2px dashed var(--uc-line)",
                padding: "20px",
                textAlign: "center",
                fontSize: "11px",
                color: "var(--uc-grey)",
                background: "#fafafa",
                borderRadius: "var(--r-xs)",
                cursor: "pointer",
              }}
            >
              📸 Click to upload 3D renders or site hero photos (Supports WebP, JPG, PNG · ImageKit Auto-Compressed)
            </div>
          </div>
        </FormGrid>

        {/* VISIBILITY TOGGLES */}
        <div style={{ marginTop: "16px", padding: "14px", background: "#f3f6fa", borderRadius: "var(--r-xs)", display: "flex", gap: "24px", flexWrap: "wrap" }}>
          <label style={{ fontSize: "11px", fontWeight: 700, color: "var(--uc-navy)", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              style={{ width: "16px", height: "16px", accentColor: "var(--uc-wine)" }}
            />
            ✓ Publish to Public Portfolio (Visible at urbancode.ng/projects)
          </label>
          <label style={{ fontSize: "11px", fontWeight: 700, color: "var(--uc-wine)", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={isFeatured}
              onChange={(e) => setIsFeatured(e.target.checked)}
              style={{ width: "16px", height: "16px", accentColor: "var(--uc-wine)" }}
            />
            ★ Feature in Homepage "Selected Work" Hero Grid
          </label>
        </div>

        <div style={{ marginTop: "18px", display: "flex", gap: "10px" }}>
          <Button variant="primary" size="md" onClick={handlePublish}>
            ✓ Publish to Public Website
          </Button>
          <Button variant="outline" size="md" onClick={() => alert("Draft saved in offline store.")}>
            Save Draft
          </Button>
        </div>
      </Card>

      {/* LIVE PUBLIC DIRECTORY */}
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
          <h3 style={{ fontSize: "16px" }}>Live Public Showcase Directory</h3>
          <span style={{ fontSize: "10px", color: "var(--uc-grey)" }}>Syncs directly with public frontend</span>
        </div>

        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px" }}>
          <thead>
            <tr style={{ background: "#fafafa" }}>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Project</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Category</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Location</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Status</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Homepage Feature</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id} style={{ borderBottom: "1px solid var(--uc-line)" }}>
                <td style={{ padding: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <div style={{ width: "44px", height: "32px", backgroundImage: `url(${p.heroImage})`, backgroundSize: "cover", backgroundPosition: "center", borderRadius: "2px" }} />
                    <div>
                      <strong>{p.title}</strong>
                      <div style={{ fontSize: "9px", color: "var(--uc-grey)" }}>{p.year}</div>
                    </div>
                  </div>
                </td>
                <td>{p.category}</td>
                <td>{p.location}</td>
                <td>
                  <Pill tone={p.isPublishedPublic ? "green" : "default"}>
                    {p.isPublishedPublic ? "Published Live" : "Draft"}
                  </Pill>
                </td>
                <td>
                  {p.isFeaturedOnHome ? (
                    <Pill tone="wine">★ Featured on Home</Pill>
                  ) : (
                    <Pill tone="default">Portfolio Only</Pill>
                  )}
                </td>
                <td>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <Button variant="outline" size="sm" onClick={() => handleEditClick(p)}>
                      Edit
                    </Button>
                    <a href={`/projects/${p.slug}`} target="_blank">
                      <Button variant="navy" size="sm">
                        View Live
                      </Button>
                    </a>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </WorkspaceShell>
  );
}
