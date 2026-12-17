"use client";

import styled from "styled-components";
import { PublicNav, PublicFooter } from "@/layouts";
import { Button } from "@/components";
import Link from "next/link";
import { MOCK_MILESTONES } from "@/constants/mockData";

const ProcessGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 18px;
  margin-top: 32px;

  .process-step {
    padding: 24px;
    background: var(--uc-paper);
    border: 1px solid var(--uc-line);
    border-radius: var(--r-xs);
    position: relative;

    .num {
      color: var(--uc-wine);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.1em;
    }

    h3 {
      font-size: 18px;
      margin: 8px 0;
    }

    p {
      font-size: 11px;
      color: var(--uc-grey);
      line-height: 1.6;
    }
  }

  @media (max-width: 860px) {
    grid-template-columns: 1fr;
  }
`;

export default function ProcessWrapper() {
  return (
    <div>
      <PublicNav />
      <div style={{ padding: "50px 48px", background: "var(--uc-navy)", color: "#fff" }}>
        <div style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.22em", color: "#e4cad0", fontWeight: 700, marginBottom: "10px" }}>
          How We Work
        </div>
        <h1 style={{ color: "#fff", fontSize: "40px", marginBottom: "10px" }}>
          Disciplined clarity at every milestone.
        </h1>
        <p style={{ color: "#cbd4dc", fontSize: "13px", maxWidth: "600px" }}>
          A transparent, accountable methodology from initial site soil test to final turnkey keys.
        </p>
      </div>

      <div style={{ padding: "50px 48px", background: "var(--uc-cream)" }}>
        <ProcessGrid>
          <div className="process-step">
            <span className="num">01</span>
            <h3>Discover & Site Feasibility</h3>
            <p>
              We inspect your site, analyze topographical levels, coordinate geotechnical soil tests, and
              clarify your spatial ambitions, schedule, and investment ceiling.
            </p>
          </div>
          <div className="process-step">
            <span className="num">02</span>
            <h3>Architectural & Structural Design</h3>
            <p>
              Ideas become coordinated 3D models, structural calculation sheets, mechanical/electrical
              layouts, and statutory building approval submissions.
            </p>
          </div>
          <div className="process-step">
            <span className="num">03</span>
            <h3>BOQ & Procurement Schedule</h3>
            <p>
              Our Quantity Surveyors develop a precise Bill of Quantities, locking in material allocations
              and procurement milestones to shield your budget from inflation.
            </p>
          </div>
          <div className="process-step">
            <span className="num">04</span>
            <h3>Disciplined Construction</h3>
            <p>
              Full-time resident site engineers supervise craftsmen, conduct slump and batch tests on every
              concrete pour, and maintain daily construction diaries.
            </p>
          </div>
          <div className="process-step">
            <span className="num">05</span>
            <h3>Live Client Portal Sync</h3>
            <p>
              You receive weekly approved photo updates, track material deliveries into the site store, and
              chat directly with the project directors in your private client portal.
            </p>
          </div>
          <div className="process-step">
            <span className="num">06</span>
            <h3>Quality Handover & Snag Sign-Off</h3>
            <p>
              We inspect every room against detailed snagging lists, deliver as-built drawings, operations
              manuals, and formally hand over your completed space.
            </p>
          </div>
        </ProcessGrid>

        <div style={{ marginTop: "40px", textAlign: "center" }}>
          <Link href="/book-a-consultation">
            <Button variant="primary" size="lg">
              Book a Project Consultation
            </Button>
          </Link>
        </div>
      </div>
      <PublicFooter />
    </div>
  );
}
