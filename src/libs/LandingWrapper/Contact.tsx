"use client";

import styled from "styled-components";
import { PublicNav, PublicFooter } from "@/layouts";
import { Button } from "@/components";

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
              onClick={() => alert("Connecting to UrbanCode WhatsApp support (+234 803 422 3610)...")}
            >
              💬 Chat Directly on WhatsApp
            </Button>
          </div>
        </ContactInfoCard>

        <div style={{ background: "var(--uc-cream)", padding: "36px", borderRadius: "var(--r-sm)", border: "1px solid var(--uc-line)" }}>
          <h3 style={{ fontSize: "22px", marginBottom: "12px" }}>Direct Studio Enquiry</h3>
          <p style={{ fontSize: "12px", color: "var(--uc-grey)", marginBottom: "20px" }}>
            Leave a message and one of our project directors will follow up with you within one business day.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div>
              <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Your Name</label>
              <input placeholder="Full Name" style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }} />
            </div>
            <div>
              <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Phone / WhatsApp Number</label>
              <input placeholder="0800 000 0000" style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }} />
            </div>
            <div>
              <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Email Address</label>
              <input placeholder="name@email.com" style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }} />
            </div>
            <div>
              <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>Message / Site Location</label>
              <textarea placeholder="Tell us about your proposed project..." style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px", minHeight: "80px" }} />
            </div>
            <Button variant="navy" size="md" onClick={() => alert("Message sent successfully! Our studio team will get back to you shortly.")}>
              Send Direct Message
            </Button>
          </div>
        </div>
      </ContactSplit>
      <PublicFooter />
    </div>
  );
}
