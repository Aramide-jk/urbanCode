"use client";

import styled, { css } from "styled-components";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "navy" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

interface IButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
  icon?: ReactNode;
}

const StyledButton = styled.button<{ $variant: ButtonVariant; $size: ButtonSize }>`
  font-family: var(--font-sans);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  border-radius: var(--r-xs);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: all 0.18s ease;
  white-space: nowrap;

  /* Sizes */
  ${(p) =>
    p.$size === "sm" &&
    css`
      font-size: 10px;
      padding: 6px 12px;
    `}
  ${(p) =>
    p.$size === "md" &&
    css`
      font-size: 11px;
      padding: 10px 18px;
    `}
  ${(p) =>
    p.$size === "lg" &&
    css`
      font-size: 12px;
      padding: 13px 24px;
    `}

  /* Variants */
  ${(p) =>
    p.$variant === "primary" &&
    css`
      background: var(--uc-wine);
      color: #ffffff;
      border: 1px solid var(--uc-wine);
      &:hover {
        background: var(--uc-wine-hover);
        border-color: var(--uc-wine-hover);
      }
    `}

  ${(p) =>
    p.$variant === "navy" &&
    css`
      background: var(--uc-navy);
      color: #ffffff;
      border: 1px solid var(--uc-navy);
      &:hover {
        background: var(--uc-navy-soft);
      }
    `}

  ${(p) =>
    p.$variant === "outline" &&
    css`
      background: transparent;
      color: var(--uc-navy);
      border: 1px solid var(--uc-navy);
      &:hover {
        background: rgba(16, 38, 63, 0.05);
      }
    `}

  ${(p) =>
    p.$variant === "ghost" &&
    css`
      background: transparent;
      color: var(--uc-ink);
      border: 1px solid transparent;
      &:hover {
        background: rgba(16, 38, 63, 0.05);
      }
    `}

  ${(p) =>
    p.$variant === "danger" &&
    css`
      background: var(--uc-danger);
      color: #ffffff;
      border: 1px solid var(--uc-danger);
      &:hover {
        opacity: 0.9;
      }
    `}

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

export default function Button({
  variant = "primary",
  size = "md",
  children,
  icon,
  ...props
}: IButtonProps) {
  return (
    <StyledButton $variant={variant} $size={size} {...props}>
      {icon && <span>{icon}</span>}
      {children}
    </StyledButton>
  );
}
