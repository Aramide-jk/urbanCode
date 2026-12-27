"use client";

import { useState } from "react";
import styled from "styled-components";
import { PublicNav, PublicFooter } from "@/layouts";
import { Button } from "@/components";
import { openWhatsApp } from "@/lib/whatsapp";
import { savePublicEnquiry } from "@/lib/public-enquiry";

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
  const [prepared, setPrepared] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const details = new FormData(e.currentTarget);
    setSaving(true); setError("");
    try {
      await savePublicEnquiry({ kind: "quotation", name: String(details.get("name")), email: String(details.get("email")), phone: String(details.get("phone")), details: {
        location: String(details.get("location")), type: String(details.get("type")), scope: String(details.get("scope")), description: String(details.get("description") || ""),
      } });
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Could not save your request."); setSaving(false); return; }
    openWhatsApp([
      "Hello UrbanCode, I would like to request a project quotation.",
      `Name: ${details.get("name")}`,
      `Phone / WhatsApp: ${details.get("phone")}`,
      `Email: ${details.get("email")}`,
      `Project location: ${details.get("location")}`,
      `Project type: ${details.get("type")}`,
      `Service required: ${details.get("scope")}`,
      `Project description: ${details.get("description") || "Not provided"}`,
    ].join("\n"));
    setPrepared(true);
    setSaving(false);
  };

  return (
    <div>
      <PublicNav />
      <FormShell>
        <FormIntro>
          <div className="eyebrow">Start a project</div>
          <h1>Request a comprehensive quotation.</h1>
          <p>
            Share what you know about your site and spatial needs. Your request is saved for our team,
            and you can also continue the conversation in WhatsApp.
          </p>

          <div className="meta">
            <strong>UrbanCode Studio</strong><br />
            Zaria, Kaduna State, Nigeria<br />
            0803 422 3610 · urbancode@gmail.com
          </div>
        </FormIntro>

        <FormPanel>
          <div style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.15em", color: "var(--uc-wine)", fontWeight: 700 }}>
            Project Enquiry
          </div>
          <h2 style={{ fontSize: "24px", margin: "6px 0 16px" }}>Tell us about your project</h2>

          {prepared && <p role="status" style={{ padding: "12px", background: "var(--uc-green-bg)", borderRadius: "var(--r-xs)", fontSize: "12px" }}>Your quotation request was saved. You can also press Send in WhatsApp to message us directly.</p>}
          {error && <p role="alert" style={{ color: "var(--uc-wine)", marginBottom: 12 }}>{error}</p>}
          <form onSubmit={handleSubmit}>
              <FormGrid>
                <div className="field">
                  <label htmlFor="quote-name">Full Name</label>
                  <input id="quote-name" name="name" required autoComplete="name" placeholder="Your full name" />
                </div>
                <div className="field">
                  <label htmlFor="quote-phone">Phone Number (WhatsApp)</label>
                  <input id="quote-phone" name="phone" type="tel" required autoComplete="tel" placeholder="0803 000 0000" />
                </div>
                <div className="field">
                  <label htmlFor="quote-email">Email Address</label>
                  <input id="quote-email" name="email" required type="email" autoComplete="email" placeholder="name@email.com" />
                </div>
                <div className="field">
                  <label htmlFor="quote-location">Project Location (City, State)</label>
                  <input id="quote-location" name="location" required placeholder="e.g. Kaduna, Abuja, Zaria, Kano" />
                </div>
                <div className="field">
                  <label htmlFor="quote-type">Project Typology</label>
                  <select id="quote-type" name="type">
                    <option>Private Residential Residence</option>
                    <option>Commercial / Office Complex</option>
                    <option>Healthcare / Institutional</option>
                    <option>Estate Masterplan</option>
                    <option>Renovation & Expansion</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="quote-scope">Scope of Service Required</label>
                  <select id="quote-scope" name="scope">
                    <option>Turnkey: Architecture + Construction</option>
                    <option>Architectural Design & Approvals</option>
                    <option>Construction Delivery Only</option>
                    <option>Project & Cost Management (QS)</option>
                  </select>
                </div>
                <div className="field full">
                  <label htmlFor="quote-description">Project Description / Goals</label>
                  <textarea id="quote-description" name="description" placeholder="Describe the site, desired number of bedrooms/spaces, special finishes, or design inspiration..." />
                </div>
                <div className="field full">
                  <p style={{ fontSize: "11px", color: "var(--uc-grey)" }}>Have a survey, sketch, or brief? Attach it in WhatsApp after sending your message.</p>
                </div>
              </FormGrid>

              <div style={{ marginTop: "24px", display: "flex", gap: "12px" }}>
                <Button variant="primary" size="md" type="submit" disabled={saving}>
                  {saving ? "Saving request…" : "Submit request & open WhatsApp"}
                </Button>
              </div>
          </form>
        </FormPanel>
      </FormShell>
      <PublicFooter />
    </div>
  );
}
