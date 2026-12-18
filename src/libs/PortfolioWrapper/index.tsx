"use client";

import { useState } from "react";
import Link from "next/link";
import { PublicNav, PublicFooter } from "@/layouts";
import { Pill } from "@/components";
import { FilterBar, PortfolioHero, PortfolioSection, ProjectsGrid } from "./styled";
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
      <PortfolioHero>
        <div className="eyebrow">Our Work</div>
        <h1>Selected projects across Nigeria.</h1>
        <p>A curated portfolio of completed, ongoing, and concept architecture.</p>
      </PortfolioHero>

      <PortfolioSection>
        <FilterBar aria-label="Filter projects by type">
          {["All", "Residential", "Commercial", "Healthcare", "Renovation"].map((cat) => (
            <button
              key={cat}
              className={filter === cat ? "active" : ""}
              aria-pressed={filter === cat}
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
                <span className="view-project">View project →</span>
              </div>
            </Link>
          ))}
        </ProjectsGrid>
      </PortfolioSection>
      <PublicFooter />
    </div>
  );
}
