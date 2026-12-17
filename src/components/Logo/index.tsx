"use client";

import Link from "next/link";
import styled from "styled-components";

interface ILogoProps {
  light?: boolean;
  size?: "sm" | "md" | "lg";
  href?: string;
}

const BrandRoot = styled.div<{ $light?: boolean; $size?: string }>`
  font-family: var(--font-sans);
  font-weight: 700;
  letter-spacing: 0.14em;
  color: ${(p) => (p.$light ? "#FFFFFF" : "var(--uc-navy)")};
  font-size: ${(p) => (p.$size === "lg" ? "24px" : p.$size === "sm" ? "15px" : "18px")};
  display: inline-flex;
  flex-direction: column;
  text-decoration: none;
  cursor: pointer;

  i {
    color: var(--uc-wine);
    font-style: normal;
  }

  small {
    display: block;
    font-size: 6px;
    letter-spacing: 0.28em;
    margin-top: 3px;
    font-weight: 600;
    color: ${(p) => (p.$light ? "#CAD3DC" : "var(--uc-grey)")};
    text-transform: uppercase;
  }
`;

export default function Logo({ light = false, size = "md", href = "/" }: ILogoProps) {
  return (
    <Link href={href}>
      <BrandRoot $light={light} $size={size}>
        <span>URBAN<i>·</i>CODE</span>
        <small>ARCHITECTURE · CONSTRUCTION · DEVELOPMENT</small>
      </BrandRoot>
    </Link>
  );
}
