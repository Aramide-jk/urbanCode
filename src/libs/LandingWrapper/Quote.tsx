"use client";

import { useState } from "react";
import styled from "styled-components";
import { PublicNav, PublicFooter } from "@/layouts";
import { Button } from "@/components";

const FormShell = styled.div`
  display: grid;
  grid-template-columns: 0.8fr 1.2fr;
  min-height: 600px;
  background: var(--uc-paper);

  @media (max-width: 860px) {
    grid-template-columns: 1fr;
  }
`;

const FormIntro = styled.div`
  padding: 50px 44px;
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
    font-size: clamp(30px, 4vw, 42px);
    color: #fff;
    margin-bottom: 14px;
    line-height: 1.1;
  }

  p {
    font-size: 12px;
    color: #cad3dc;
    line-height: 1.7;
  }

  .meta {
    margin-top: 48px;
    font-size: 11px;
    line-height: 1.9;
    color: #aebbc7;
  }
`;

const FormPanel = styled.div`
  padding: 44px;

  @media (max-width: 600px) {
    padding: 24px 20px;
  }
`;

const FormGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-top: 20px;

  .field {
    display: flex;
    flex-direction: column;
    gap: 5px;

    &.full {
      grid-column: 1 / -1;
    }

    label {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: var(--uc-navy);
      font-weight: 700;
    }

    input,
    select,
    textarea {
      border: 1px solid var(--uc-line);
      background: #fff;
      padding: 10px 12px;
      border-radius: var(--r-xs);
      font-size: 12px;
      color: var(--uc-ink);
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

export default function QuoteWrapper() {
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div>
      <PublicNav />
      <FormShell>
        <FormIntro>
          <div className="eyebrow">Start a project</div>
          <h1>Request a comprehensive quotation.</h1>
          <p>
            Share what you know about your site, spatial needs, and budget. Our directors will review the
            information and contact you within 24 hours to schedule an initial review.
          </p>

          <div className="meta">
            <strong>UrbanCode Studio</strong><br />
            Zaria, Kaduna State, Nigeria<br />
            0803 422 3610 · urbancode@gmail.com
          </div>
        </FormIntro>

        <FormPanel>
          <div style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.15em", color: "var(--uc-wine)", fontWeight: 700 }}>
            Project Enquiry · Step 1 of 2
          </div>
          <h2 style={{ fontSize: "24px", margin: "6px 0 16px" }}>Tell us about your project</h2>

          {submitted ? (
            <div style={{ padding: "30px", background: "var(--uc-green-bg)", border: "1px solid var(--uc-green)", borderRadius: "var(--r-xs)" }}>
              <h3 style={{ color: "var(--uc-green)", marginBottom: "8px" }}>Enquiry Received Successfully!</h3>
              <p style={{ fontSize: "12px", color: "var(--uc-ink)" }}>
                Thank you. We have recorded your project details. One of our principal architects will reach out to your phone or WhatsApp shortly.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <FormGrid>
                <div className="field">
                  <label>Full Name</label>
                  <input required placeholder="Your full name" />
                </div>
                <div className="field">
                  <label>Phone Number (WhatsApp)</label>
                  <input required placeholder="0803 000 0000" />
                </div>
                <div className="field">
                  <label>Email Address</label>
                  <input required type="email" placeholder="name@email.com" />
                </div>
                <div className="field">
                  <label>Project Location (City, State)</label>
                  <input required placeholder="e.g. Kaduna, Abuja, Zaria, Kano" />
                </div>
                <div className="field">
                  <label>Project Typology</label>
                  <select>
                    <option>Private Residential Residence</option>
                    <option>Commercial / Office Complex</option>
                    <option>Healthcare / Institutional</option>
                    <option>Estate Masterplan</option>
                    <option>Renovation & Expansion</option>
                  </select>
                </div>
                <div className="field">
                  <label>Scope of Service Required</label>
                  <select>
                    <option>Turnkey: Architecture + Construction</option>
                    <option>Architectural Design & Approvals</option>
                    <option>Construction Delivery Only</option>
                    <option>Project & Cost Management (QS)</option>
                  </select>
                </div>
                <div className="field full">
                  <label>Project Description / Goals</label>
                  <textarea placeholder="Describe the site, desired number of bedrooms/spaces, special finishes, or design inspiration..." />
                </div>
                <div className="field full">
                  <label>Supporting Documents (Land Survey, Sketches, Brief)</label>
                  <div
                    style={{
                      border: "1px dashed var(--uc-line)",
                      padding: "20px",
                      textAlign: "center",
                      fontSize: "11px",
                      color: "var(--uc-grey)",
                      background: "#fafafa",
                      borderRadius: "var(--r-xs)",
                      cursor: "pointer",
                    }}
                  >
                    📁 Drop land survey, deed, or architectural brief here (PDF, DWG, PNG)
                  </div>
                </div>
              </FormGrid>

              <div style={{ marginTop: "24px", display: "flex", gap: "12px" }}>
                <Button variant="primary" size="md" type="submit">
                  Submit Project Enquiry
                </Button>
                <Button variant="outline" size="md" type="button" onClick={() => alert("Draft saved locally.")}>
                  Save and finish later
                </Button>
              </div>
            </form>
          )}
        </FormPanel>
      </FormShell>
      <PublicFooter />
    </div>
  );
}
