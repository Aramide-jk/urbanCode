"use client";

import { useState } from "react";
import styled from "styled-components";
import { PublicNav, PublicFooter } from "@/layouts";
import { Button } from "@/components";
import { openWhatsApp } from "@/lib/whatsapp";
import { savePublicEnquiry } from "@/lib/public-enquiry";

const BookingShell = styled.div`
  display: grid;
  grid-template-columns: 0.8fr 1.2fr;
  min-height: 600px;
  background: var(--uc-paper);

  @media (max-width: 860px) {
    grid-template-columns: 1fr;
  }
`;

const Intro = styled.div`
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
`;

const MeetingCard = styled.div<{ $selected: boolean }>`
  padding: 16px;
  border: 2px solid ${(p) => (p.$selected ? "var(--uc-wine)" : "var(--uc-line)")};
  background: ${(p) => (p.$selected ? "var(--uc-cream)" : "#fff")};
  border-radius: var(--r-xs);
  cursor: pointer;
  transition: all 0.15s ease;

  h3 {
    font-size: 15px;
    margin: 4px 0 2px;
  }

  p {
    font-size: 10px;
    color: var(--uc-grey);
  }
`;

export default function BookingWrapper() {
  const [selectedFormat, setSelectedFormat] = useState("call");
  const [prepared, setPrepared] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const requestConsultation = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const details = new FormData(event.currentTarget);
    const format = {
      call: "Discovery Call",
      office: "Project Consultation at Zaria Studio",
      site: "Site Inspection",
      corporate: "Corporate Briefing",
    }[selectedFormat as "call" | "office" | "site" | "corporate"];
    setSaving(true); setError("");
    try {
      await savePublicEnquiry({ kind: "consultation", name: String(details.get("name")), email: String(details.get("email") || ""), phone: String(details.get("phone")), details: {
        format, date: String(details.get("date")), time: String(details.get("time")), message: String(details.get("message") || ""),
      } });
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Could not save your request."); setSaving(false); return; }
    openWhatsApp([
      "Hello UrbanCode, I would like to request a consultation.",
      `Name: ${details.get("name")}`,
      `Phone: ${details.get("phone")}`,
      `Meeting format: ${format}`,
      `Preferred date: ${details.get("date")}`,
      `Time slot: ${details.get("time")}`,
      `Project details: ${details.get("message") || "Not provided"}`,
    ].join("\n"));
    setPrepared(true);
    setSaving(false);
  };

  return (
    <div>
      <PublicNav />
      <BookingShell>
        <Intro>
          <div className="eyebrow">Consultation</div>
          <h1>Let’s talk through your ideas.</h1>
          <p>
            Choose the most convenient format. Our team will review your project brief and confirm your
            consultation request. You can also send the details directly in WhatsApp.
          </p>
        </Intro>

        <div style={{ padding: "44px" }}>
          <div style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.15em", color: "var(--uc-wine)", fontWeight: 700 }}>
            Consultation Request
          </div>
          <h2 style={{ fontSize: "24px", margin: "6px 0 18px" }}>Choose a Meeting Format</h2>

          {prepared && <p role="status" style={{ padding: "12px", background: "var(--uc-green-bg)", borderRadius: "var(--r-xs)", fontSize: "12px" }}>Your consultation request was saved. You can also press Send in WhatsApp to message us directly.</p>}
          {error && <p role="alert" style={{ color: "var(--uc-wine)", marginBottom: 12 }}>{error}</p>}
          <form onSubmit={requestConsultation}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "20px" }}>
                <MeetingCard $selected={selectedFormat === "call"} onClick={() => setSelectedFormat("call")}>
                  <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-wine)", fontWeight: 700 }}>Virtual</span>
                  <h3>Discovery Call</h3>
                  <p>20 minutes · Google Meet / Zoom</p>
                </MeetingCard>

                <MeetingCard $selected={selectedFormat === "office"} onClick={() => setSelectedFormat("office")}>
                  <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-navy)", fontWeight: 700 }}>In-Person</span>
                  <h3>Project Consultation</h3>
                  <p>45 minutes · Zaria Studio Office</p>
                </MeetingCard>

                <MeetingCard $selected={selectedFormat === "site"} onClick={() => setSelectedFormat("site")}>
                  <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-green)", fontWeight: 700 }}>On-Site</span>
                  <h3>Site Inspection</h3>
                  <p>Kaduna, Abuja, Kano, Zaria</p>
                </MeetingCard>

                <MeetingCard $selected={selectedFormat === "corporate"} onClick={() => setSelectedFormat("corporate")}>
                  <span style={{ fontSize: "9px", textTransform: "uppercase", color: "var(--uc-blue-badge)", fontWeight: 700 }}>Institutional</span>
                  <h3>Corporate Briefing</h3>
                  <p>Tailored session for organizations</p>
                </MeetingCard>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                <div>
                  <label htmlFor="booking-name" style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Full Name</label>
                  <input id="booking-name" name="name" required autoComplete="name" placeholder="Your Name" style={{ width: "100%", padding: "10px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }} />
                </div>
                <div>
                  <label htmlFor="booking-phone" style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Phone Number</label>
                  <input id="booking-phone" name="phone" type="tel" required autoComplete="tel" placeholder="0800 000 0000" style={{ width: "100%", padding: "10px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }} />
                </div>
                <div>
                  <label htmlFor="booking-email" style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Email Address</label>
                  <input id="booking-email" name="email" type="email" autoComplete="email" placeholder="name@email.com" style={{ width: "100%", padding: "10px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }} />
                </div>
                <div>
                  <label htmlFor="booking-date" style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Preferred Date</label>
                  <input id="booking-date" name="date" type="date" required style={{ width: "100%", padding: "10px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }} />
                </div>
                <div>
                  <label htmlFor="booking-time" style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Time Slot</label>
                  <select id="booking-time" name="time" style={{ width: "100%", padding: "10px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}>
                    <option>Morning (10:00 AM – 11:30 AM)</option>
                    <option>Afternoon (2:00 PM – 3:30 PM)</option>
                  </select>
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <label htmlFor="booking-message" style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>What would you like to discuss?</label>
                  <textarea id="booking-message" name="message" placeholder="Briefly outline your site location or architectural requirements..." style={{ width: "100%", padding: "10px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px", minHeight: "70px" }} />
                </div>
              </div>

              <div style={{ marginTop: "20px" }}>
                <Button variant="primary" size="md" type="submit" disabled={saving}>
                  {saving ? "Saving request…" : "Submit request & open WhatsApp"}
                </Button>
              </div>
          </form>
        </div>
      </BookingShell>
      <PublicFooter />
    </div>
  );
}
