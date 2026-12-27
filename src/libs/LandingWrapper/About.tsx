"use client";

import styled from "styled-components";
import { PublicNav, PublicFooter } from "@/layouts";
import { Button } from "@/components";
import Link from "next/link";

const PageHero = styled.div`
  padding: 56px 48px;
  background: var(--uc-navy);
  color: #fff;

  .eyebrow {
    font-size: 9px;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: #e4cad0;
    margin-bottom: 12px;
    font-weight: 700;
  }

  h1 {
    font-size: clamp(34px, 4.5vw, 48px);
    line-height: 1.1;
    color: #fff;
    margin-bottom: 14px;
  }

  p {
    font-size: 13px;
    color: #cad3dc;
    max-width: 620px;
    line-height: 1.7;
  }

  @media (max-width: 768px) {
    padding: 36px 20px;
  }
`;

const SplitSection = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 40px;
  align-items: center;
  padding: 54px 48px;
  background: var(--uc-paper);

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    padding: 36px 20px;
  }
`;

const ValuesGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 20px;
  margin-top: 24px;

  .val-card {
    padding: 20px;
    border: 1px solid var(--uc-line);
    background: var(--uc-cream);
    border-radius: var(--r-xs);

    h3 {
      font-size: 18px;
      margin-bottom: 6px;
    }

    p {
      font-size: 11px;
      color: var(--uc-grey);
      line-height: 1.6;
    }
  }

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
`;

export default function AboutWrapper() {
  return (
    <div>
      <PublicNav />
      <PageHero>
        <div className="eyebrow">About UrbanCode</div>
        <h1>We make ambitious ideas buildable.</h1>
        <p>
          Founded in Zaria in 2015, UrbanCode was created to solve the disconnect between architectural
          vision and actual on-site delivery in Nigeria.
        </p>
      </PageHero>

      <SplitSection>
        <div>
          <div style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.2em", color: "var(--uc-wine)", fontWeight: 700, marginBottom: "8px" }}>
            Studio Foundation
          </div>
          <h2 style={{ fontSize: "30px", marginBottom: "14px" }}>
            Rooted in Zaria.<br />
            Delivering nationwide.
          </h2>
          <p style={{ fontSize: "13px", lineHeight: 1.8, color: "var(--uc-grey)" }}>
            Our multidisciplinary practice brings architects, builders, project managers, and
            specialist engineers together under one roof. We design specifically for northern and
            central Nigeria&apos;s climate and topography, while applying world-class technical precision.
          </p>
          <div style={{ marginTop: "24px" }}>
            <Link href="/request-a-quote">
              <Button variant="primary">Start a project with us</Button>
            </Link>
          </div>
        </div>
        <div
          style={{
            height: "320px",
            background: "url('/urbancode-assets/aviation.png') center/cover",
            borderRadius: "var(--r-xs)",
          }}
        />
      </SplitSection>

      <div style={{ padding: "50px 48px", background: "var(--uc-cream)" }}>
        <h2 style={{ fontSize: "28px", marginBottom: "8px" }}>Our Core Studio Values</h2>
        <p style={{ fontSize: "12px", color: "var(--uc-grey)" }}>
          The operating principles that guide every sketch, concrete pour, and client conversation.
        </p>
        <ValuesGrid>
          <div className="val-card">
            <h3>Integrity</h3>
            <p>Clear, honest cost advice, transparent material tracking, and accountable on-site execution.</p>
          </div>
          <div className="val-card">
            <h3>Craft</h3>
            <p>Rigorous attention to structural formwork, masonry bonds, and durable architectural details.</p>
          </div>
          <div className="val-card">
            <h3>Context</h3>
            <p>Designs that respond to local microclimates, thermal orientation, natural ventilation, and culture.</p>
          </div>
          <div className="val-card">
            <h3>Endurance</h3>
            <p>Spaces engineered with lasting structural value that age gracefully over decades.</p>
          </div>
        </ValuesGrid>
      </div>

      <PublicFooter />
    </div>
  );
}
