"use client";

import styled from "styled-components";
import type { HTMLAttributes, ReactNode } from "react";

interface ICardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padding?: string;
}

const StyledCard = styled.div<{ $padding?: string }>`
  background: var(--uc-paper);
  border: 1px solid var(--uc-line);
  border-radius: var(--r-sm);
  padding: ${(p) => p.$padding || "20px"};
  box-shadow: var(--shadow-sm);
`;

export default function Card({ children, padding, ...props }: ICardProps) {
  return (
    <StyledCard $padding={padding} {...props}>
      {children}
    </StyledCard>
  );
}
