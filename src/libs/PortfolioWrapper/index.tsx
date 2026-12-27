"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PublicNav, PublicFooter } from "@/layouts";
import { Pill } from "@/components";
import { FilterBar, PortfolioHero, PortfolioSection, ProjectsGrid } from "./styled";
type Work = { id:string;slug:string;title:string;category:string;location:string;hero_image:string|null;status_label:string };

export default function PortfolioWrapper() {
  const [filter, setFilter] = useState("All");
  const [projects,setProjects]=useState<Work[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{fetch("/api/portfolio").then(async r=>{if(!r.ok)throw Error();return r.json()}).then(r=>setProjects(r.data)).catch(()=>setError("Portfolio could not be loaded. Please try again later."))},[]);

  const filtered =
    filter === "All"
      ? projects
      : projects.filter((p) => p.category.toLowerCase() === filter.toLowerCase());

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
          {error && <p role="alert">{error}</p>}
          {filtered.map((p) => (
            <Link key={p.id} href={`/projects/${p.slug}`} className="project-card">
              <div className="media" style={{ backgroundImage: p.hero_image ? `url(${p.hero_image})` : undefined }}>
                <div style={{ position: "absolute", top: "10px", left: "10px" }}>
                  <Pill tone="default">
                    {p.status_label}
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
