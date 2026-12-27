"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PublicNav, PublicFooter } from "@/layouts";
import { Button } from "@/components";
import {
  HeroSection,
  HeroCopy,
  CredibilityBand,
  StatsGrid,
  SelectedWorkSection,
  ProjectMosaic,
} from "./styled";
type Work = {id:string;slug:string;title:string;category:string;location:string;hero_image:string|null;is_featured:boolean};

export default function LandingWrapper() {
  const [featured,setFeatured]=useState<Work[]>([]);
  useEffect(()=>{fetch("/api/portfolio").then(r=>r.json()).then(r=>setFeatured((r.data??[]).filter((p:Work)=>p.is_featured))).catch(()=>{})},[]);

  return (
    <div>
      <PublicNav />

      {/* HERO SECTION */}
      <HeroSection>
        <HeroCopy>
          <div className="eyebrow">Zaria Based · Nationwide Delivery</div>
          <h1>
            Designed with purpose.<br />
            Built to endure.
          </h1>
          <p>
            Integrated architecture, construction, and property development under one roof. We unite
            design intelligence with site discipline to create enduring spaces across Nigeria.
          </p>
          <div className="actions">
            <Link href="/projects">
              <Button variant="primary" size="md">
                Explore Projects
              </Button>
            </Link>
            <Link href="/book-a-consultation">
              <Button
                variant="outline"
                size="md"
                style={{ color: "#fff", borderColor: "#fff" }}
              >
                Book a consultation
              </Button>
            </Link>
          </div>
        </HeroCopy>
      </HeroSection>

      {/* CREDIBILITY BAND */}
      <CredibilityBand>
        <div className="eyebrow">UrbanCode Studio · Since 2015</div>
        <h2>One accountable team from first sketch to final handover.</h2>
        <p className="lede">
          We bring architects, structural engineers, builders, and quantity surveyors together to
          eliminate costly miscommunications and delays.
        </p>

        <StatsGrid>
          <div className="stat">
            <strong>2015</strong>
            <span>Established in Zaria</span>
          </div>
          <div className="stat">
            <strong>36</strong>
            <span>States Covered</span>
          </div>
          <div className="stat">
            <strong>6</strong>
            <span>Integrated Disciplines</span>
          </div>
          <div className="stat">
            <strong>100%</strong>
            <span>Live Client Transparency</span>
          </div>
        </StatsGrid>
      </CredibilityBand>

      {/* SELECTED WORK */}
      <SelectedWorkSection>
        <div className="eyebrow">Selected Portfolio</div>
        <h2>Spaces shaped around people.</h2>

        <ProjectMosaic>
          {featured.map((p) => (
            <Link key={p.id} href={`/projects/${p.slug}`} className="tile" style={{ backgroundImage: p.hero_image ? `url(${p.hero_image})` : undefined }}>
              <div className="caption">
                <b>{p.title}</b>
                <span>
                  {p.category} · {p.location}
                </span>
              </div>
            </Link>
          ))}
        </ProjectMosaic>
      </SelectedWorkSection>

      <PublicFooter />
    </div>
  );
}
