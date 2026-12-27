"use client";

import Link from "next/link";
import { PublicNav, PublicFooter } from "@/layouts";
import { Button } from "@/components";
import { FactsMatrix } from "./styled";
type Work = {slug:string;title:string;category:string;location:string;year:number;status_label:string;services_delivered:string;description:string;hero_image:string|null;gallery_images:string[]};
export default function DetailWrapper({ project }: {project:Work}) {

  return (
    <div>
      <PublicNav />
      {/* FULL COVER HERO */}
      <div
        style={{
          height: "420px",
          backgroundImage: project.hero_image ? `url(${project.hero_image})` : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
          position: "relative",
        }}
      />

      <div style={{ padding: "50px 48px", background: "var(--uc-paper)" }}>
        <div style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.2em", color: "var(--uc-wine)", fontWeight: 700 }}>
          {project.category} · {project.location} · {project.year}
        </div>
        <h1 style={{ fontSize: "40px", margin: "8px 0 16px" }}>{project.title}</h1>

        <FactsMatrix>
          <div className="fact">
            <small>Location</small>
            <strong>{project.location}</strong>
          </div>
          <div className="fact">
            <small>Scope</small>
            <strong>{project.services_delivered}</strong>
          </div>
          <div className="fact">
            <small>Status</small>
            <strong>{project.status_label}</strong>
          </div>
        </FactsMatrix>

        <div style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: "40px", alignItems: "center" }}>
          <div>
            <h3 style={{ fontSize: "22px", marginBottom: "12px" }}>Climatic Design & Architecture</h3>
            <p style={{ fontSize: "13px", lineHeight: 1.8, color: "var(--uc-grey)" }}>
              {project.description}
            </p>
            <div style={{ marginTop: "24px" }}>
              <Link href="/book-a-consultation">
                <Button variant="primary">Discuss a Similar Project</Button>
              </Link>
            </div>
          </div>
          <div
            style={{
              padding: "24px",
              borderLeft: "3px solid var(--uc-wine)",
              background: "var(--uc-cream)",
              fontFamily: "var(--font-serif)",
              fontSize: "20px",
              lineHeight: 1.5,
              color: "var(--uc-navy)",
            }}
          >
            UrbanCode architecture · construction · development
          </div>
        </div>

        {/* GALLERY MOSAIC */}
        <div style={{ marginTop: "40px" }}>
          <h3 style={{ fontSize: "20px", marginBottom: "16px" }}>Project Drawings & Construction Renders</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px" }}>
            {project.gallery_images.map((img, idx) => (
              <div
                key={idx}
                style={{
                  height: "200px",
                  backgroundImage: `url(${img})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  borderRadius: "var(--r-xs)",
                }}
              />
            ))}
          </div>
        </div>
      </div>
      <PublicFooter />
    </div>
  );
}
