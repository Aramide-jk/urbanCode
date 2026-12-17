"use client";

import styled, { css } from "styled-components";
import type { ReactNode } from "react";

export type PillTone = "green" | "amber" | "blue" | "navy" | "wine" | "default";

interface IPillProps {
  tone?: PillTone;
  children: ReactNode;
}

const StyledPill = styled.span<{ $tone: PillTone }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: var(--r-pill);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;

  ${(p) =>
    p.$tone === "green" &&
    css`
      background: var(--uc-green-bg);
      color: var(--uc-green);
    `}

  ${(p) =>
    p.$tone === "amber" &&
    css`
      background: var(--uc-amber-bg);
      color: var(--uc-amber);
    `}

  ${(p) =>
    p.$tone === "blue" &&
    css`
      background: var(--uc-blue-bg);
      color: var(--uc-blue-badge);
    `}

  ${(p) =>
    p.$tone === "navy" &&
    css`
      background: var(--uc-navy);
      color: #ffffff;
    `}

  ${(p) =>
    p.$tone === "wine" &&
    css`
      background: var(--uc-wine);
      color: #ffffff;
    `}

  ${(p) =>
    p.$tone === "default" &&
    css`
      background: #EAE7E0;
      color: var(--uc-grey);
    `}
`;

export default function Pill({ tone = "default", children }: IPillProps) {
  return <StyledPill $tone={tone}>{children}</StyledPill>;
}
