"use client";

import styled from "styled-components";
import { PublicNav, PublicFooter } from "@/layouts";
import { Button } from "@/components";
import Link from "next/link";

const ServicesGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 22px;
  margin-top: 32px;

  .service-card {
    padding: 24px;
    background: var(--uc-paper);
    border: 1px solid var(--uc-line);
    border-radius: var(--r-xs);

    .num {
      color: var(--uc-wine);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.1em;
    }

    h3 {
      font-size: 20px;
      margin: 8px 0;
    }

    p {
      font-size: 12px;
      color: var(--uc-grey);
      line-height: 1.65;
    }
  }

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
  }
`;

export default function ServicesWrapper() {
  return (
    <div>
      <PublicNav />
      <div style={{ padding: "50px 48px", background: "var(--uc-navy)", color: "#fff" }}>
        <div style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.22em", color: "#e4cad0", fontWeight: 700, marginBottom: "10px" }}>
          What We Deliver
        </div>
        <h1 style={{ color: "#fff", fontSize: "40px", marginBottom: "10px" }}>
          Integrated expertise.<br />
          One clear direction.
        </h1>
        <p style={{ color: "#cbd4dc", fontSize: "13px", maxWidth: "600px" }}>
          Engage one specialized scope or contract a unified turnkey partner from soil test to keys.
        </p>
      </div>

      <div style={{ padding: "50px 48px", background: "var(--uc-cream)" }}>
        <ServicesGrid>
          <div className="service-card">
            <span className="num">01</span>
            <h3>Architecture & Master Planning</h3>
            <p>
              Site planning, climate-responsive concepts, 3D visualization, detailed construction working
              drawings, and statutory building approval processing across Nigerian state urban planning boards.
            </p>
          </div>
          <div className="service-card">
            <span className="num">02</span>
            <h3>General Construction & Turnkey Delivery</h3>
            <p>
              Disciplined building execution for private residences, commercial offices, healthcare facilities,
              and educational institutions with full-time on-site resident engineers.
            </p>
          </div>
          <div className="service-card">
            <span className="num">03</span>
            <h3>Property & Estate Development</h3>
            <p>
              Feasibility studies, land syndication analysis, development infrastructure, and phased housing
              schemes designed for long-term commercial yields.
            </p>
          </div>
          <div className="service-card">
            <span className="num">04</span>
            <h3>Structural & Civil Engineering</h3>
            <p>
              Soil investigation correlation, reinforced concrete design, foundation calculations, heavy
              steel trusses, and storm drainage systems stamped by registered COREN engineers.
            </p>
          </div>
          <div className="service-card">
            <span className="num">05</span>
            <h3>Renovation & Adaptive Reuse</h3>
            <p>
              Structural retrofits, aesthetic modernization, spatial reconfiguration, and facade overhauls
              that bring aging structures into contemporary high-efficiency standards.
            </p>
          </div>
          <div className="service-card">
            <span className="num">06</span>
            <h3>Project & Cost Management (QS)</h3>
            <p>
              Detailed Bill of Quantities (BOQ), material market pricing, cashflow forecasting, contractor
              valuations, and schedule enforcement from groundbreaking to final snagging.
            </p>
          </div>
        </ServicesGrid>

        <div style={{ marginTop: "40px", textAlign: "center" }}>
          <Link href="/request-a-quote">
            <Button variant="primary" size="lg">
              Discuss Your Project With Our Directors
            </Button>
          </Link>
        </div>
      </div>
      <PublicFooter />
    </div>
  );
}
