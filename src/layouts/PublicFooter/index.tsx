"use client";

import styled from "styled-components";
import { Logo } from "@/components";

const FooterRoot = styled.footer`
  background: var(--uc-navy-deep);
  color: #d6dde2;
  padding: 48px 42px;
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  font-size: 11px;
  line-height: 1.8;
  border-top: 1px solid rgba(255, 255, 255, 0.08);

  @media (max-width: 768px) {
    padding: 36px 20px;
    flex-direction: column;
    align-items: flex-start;
    gap: 24px;
  }
`;

export default function PublicFooter() {
  return (
    <FooterRoot>
      <div>
        <Logo light />
        <p style={{ marginTop: "12px", color: "#a5b3bf", maxWidth: "420px" }}>
          Integrated architecture, construction, and property development studio rooted in Zaria,
          Kaduna State, delivering enduring physical spaces across Nigeria.
        </p>
      </div>
      <div style={{ textAlign: "right" }}>
        <div style={{ fontWeight: 600, color: "#fff" }}>Zaria Studio · Projects Nationwide</div>
        <div>0803 422 3610 · urbancode@gmail.com</div>
        <div style={{ fontSize: "9px", color: "#74828f", marginTop: "8px" }}>
          © {new Date().getFullYear()} UrbanCode Nigeria. All rights reserved.
        </div>
      </div>
    </FooterRoot>
  );
}
