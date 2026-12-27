"use client";

import { useState, type FormEvent } from "react";
import styled from "styled-components";
import { PublicNav, PublicFooter } from "@/layouts";
import { Button } from "@/components";
import { openWhatsApp } from "@/lib/whatsapp";
import { savePublicEnquiry } from "@/lib/public-enquiry";

const ContactSplit = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 40px;
  padding: 56px 48px;
  background: var(--uc-paper);

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    padding: 36px 20px;
  }
`;

const ContactInfoCard = styled.div`
  background: var(--uc-navy);
  color: #fff;
  padding: 36px;
  border-radius: var(--r-sm);
  display: flex;
  flex-direction: column;
  justify-content: space-between;

  h3 {
    color: #fff;
    font-size: 26px;
    margin-bottom: 16px;
  }

  p {
    color: #cad3dc;
    font-size: 13px;
    line-height: 1.8;
  }

  .details {
    margin: 24px 0;
    font-size: 13px;
    line-height: 2;
    color: #e2e8ee;
  }
`;

export default function ContactWrapper() {
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const submitEnquiry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const details = new FormData(event.currentTarget);
    setSaving(true); setStatus("");
    try {
      await savePublicEnquiry({ kind: "contact", name: String(details.get("name")), email: String(details.get("email")), phone: String(details.get("phone")), details: { message: String(details.get("message")) } });
      setStatus("Your enquiry was saved. You can also send the message in WhatsApp.");
    } catch (issue) { setStatus(issue instanceof Error ? issue.message : "Could not save your enquiry."); setSaving(false); return; }
    openWhatsApp([
      "Hello UrbanCode, I would like to make an enquiry.",
      `Name: ${details.get("name")}`,
      `Phone / WhatsApp: ${details.get("phone")}`,
      `Email: ${details.get("email")}`,
      `Message / site location: ${details.get("message")}`,
    ].join("\n"));
    setSaving(false);
  };

  return (
    <div>
      <PublicNav />
      <div style={{ padding: "50px 48px", background: "var(--uc-navy)", color: "#fff" }}>
        <div style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.22em", color: "#e4cad0", fontWeight: 700, marginBottom: "10px" }}>
          Get in Touch
        </div>
        <h1 style={{ color: "#fff", fontSize: "40px", marginBottom: "10px" }}>
          Build the conversation.
        </h1>
        <p style={{ color: "#cbd4dc", fontSize: "13px", maxWidth: "600px" }}>
          We welcome consultations from prospective homeowners, commercial developers, and institutional partners across Nigeria.
        </p>
      </div>

      <ContactSplit>
        <ContactInfoCard>
          <div>
            <h3>UrbanCode Studio</h3>
            <p>Our studio in Zaria directs project teams throughout Kaduna, Abuja, Kano, and nationwide.</p>
            <div className="details">
              📍 <strong>Studio:</strong> Zaria, Kaduna State, Nigeria<br />
              📞 <strong>Phone:</strong> 0803 422 3610<br />
              ✉️ <strong>Email:</strong> urbancode@gmail.com<br />
              ⏰ <strong>Office Hours:</strong> Monday – Friday: 8:30am – 5:30pm
            </div>
          </div>
          <div>
            <Button
              variant="primary"
              size="md"
              onClick={() => openWhatsApp("Hello UrbanCode, I would like to discuss a project.")}
            >
              💬 Chat Directly on WhatsApp
            </Button>
          </div>
        </ContactInfoCard>

        <div style={{ background: "var(--uc-cream)", padding: "36px", borderRadius: "var(--r-sm)", border: "1px solid var(--uc-line)" }}>
          <h3 style={{ fontSize: "22px", marginBottom: "12px" }}>Direct Studio Enquiry</h3>
          <p style={{ fontSize: "12px", color: "var(--uc-grey)", marginBottom: "20px" }}>
            Submit your enquiry to our studio. You can also continue the conversation in WhatsApp.
          </p>
          {status && <p role="status" style={{ marginBottom: 12 }}>{status}</p>}
          <form onSubmit={submitEnquiry} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div>
              <label htmlFor="contact-name" style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Your Name</label>
              <input id="contact-name" name="name" required autoComplete="name" placeholder="Full Name" style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }} />
            </div>
            <div>
              <label htmlFor="contact-phone" style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Phone / WhatsApp Number</label>
              <input id="contact-phone" name="phone" type="tel" required autoComplete="tel" placeholder="0800 000 0000" style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }} />
            </div>
            <div>
              <label htmlFor="contact-email" style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Email Address</label>
              <input id="contact-email" name="email" type="email" required autoComplete="email" placeholder="name@email.com" style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }} />
            </div>
            <div>
              <label htmlFor="contact-message" style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Message / Site Location</label>
              <textarea id="contact-message" name="message" required placeholder="Tell us about your proposed project..." style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px", minHeight: "80px" }} />
            </div>
            <Button variant="navy" size="md" type="submit" disabled={saving}>
              {saving ? "Saving enquiry…" : "Submit enquiry & open WhatsApp"}
            </Button>
          </form>
        </div>
      </ContactSplit>
      <PublicFooter />
    </div>
  );
}
