"use client";

import { useState } from "react";
import Link from "next/link";
import { PublicNav, PublicFooter } from "@/layouts";
import { Pill } from "@/components";
import { FilterBar, ProjectsGrid } from "./styled";
import { MOCK_PROJECTS } from "@/constants/mockData";

export default function PortfolioWrapper() {
  const [filter, setFilter] = useState("All");

  const filtered =
    filter === "All"
      ? MOCK_PROJECTS
      : MOCK_PROJECTS.filter((p) => p.category.toLowerCase() === filter.toLowerCase());

  return (
    <div>
      <PublicNav />
      <div style={{ padding: "50px 48px", background: "var(--uc-navy)", color: "#fff" }}>
        <div style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.22em", color: "#e4cad0", fontWeight: 700, marginBottom: "10px" }}>
          Our Work
        </div>
        <h1 style={{ color: "#fff", fontSize: "40px", marginBottom: "10px" }}>
          Selected projects across Nigeria.
        </h1>
        <p style={{ color: "#cbd4dc", fontSize: "13px", maxWidth: "600px" }}>
          A curated portfolio of completed, ongoing, and concept architecture.
        </p>
      </div>

      <div style={{ padding: "50px 48px", background: "var(--uc-cream)" }}>
        <FilterBar>
          {["All", "Residential", "Commercial", "Healthcare", "Renovation"].map((cat) => (
            <button
              key={cat}
              className={filter === cat ? "active" : ""}
              onClick={() => setFilter(cat)}
            >
              {cat}
            </button>
          ))}
        </FilterBar>

        <ProjectsGrid>
          {filtered.map((p) => (
            <Link key={p.id} href={`/projects/${p.slug}`} className="project-card">
              <div className="media" style={{ backgroundImage: `url(${p.heroImage})` }}>
                <div style={{ position: "absolute", top: "10px", left: "10px" }}>
                  <Pill tone={p.status === "completed" ? "green" : "amber"}>
                    {p.statusLabel}
                  </Pill>
                </div>
              </div>
              <div className="body">
                <h3>{p.title}</h3>
                <small>
                  {p.category} · {p.location}
                </small>
              </div>
            </Link>
          ))}
        </ProjectsGrid>
      </div>
      <PublicFooter />
    </div>
  );
}
