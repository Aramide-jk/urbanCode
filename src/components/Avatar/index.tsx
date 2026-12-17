"use client";

import styled from "styled-components";

interface IAvatarProps {
  name: string;
  size?: number;
  imageUrl?: string;
  role?: string;
}

const AvatarRoot = styled.div<{ $size: number }>`
  width: ${(p) => p.$size}px;
  height: ${(p) => p.$size}px;
  border-radius: 50%;
  background: var(--uc-navy);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: ${(p) => Math.max(10, Math.floor(p.$size * 0.38))}px;
  text-transform: uppercase;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background-size: cover;
  background-position: center;
`;

export default function Avatar({ name, size = 36, imageUrl }: IAvatarProps) {
  const initials = name
    .split(" ")
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("");

  if (imageUrl) {
    return <AvatarRoot $size={size} style={{ backgroundImage: `url(${imageUrl})` }} />;
  }

  return <AvatarRoot $size={size}>{initials || "UC"}</AvatarRoot>;
}
