"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styled from "styled-components";
import { Logo, Button } from "@/components";

const NavRoot = styled.header`
  height: 72px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 42px;
  background: rgba(245, 241, 233, 0.98);
  border-bottom: 1px solid var(--uc-line);
  position: sticky;
  top: 0;
  z-index: 100;
  backdrop-filter: blur(8px);

  @media (max-width: 768px) {
    padding: 0 20px;
  }
`;

const NavLinks = styled.nav`
  display: flex;
  align-items: center;
  gap: 24px;
  font-size: 11px;
  font-weight: 500;
  color: var(--uc-navy);

  a {
    transition: color 0.15s ease;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    font-size: 10px;

    &:hover {
      color: var(--uc-wine);
    }

    &.active {
      color: var(--uc-wine);
      font-weight: 700;
    }
  }

  .login-pill {
    color: var(--uc-wine);
    font-weight: 700;
    border: 1px solid var(--uc-wine);
    padding: 5px 10px;
    border-radius: var(--r-xs);
    &:hover {
      background: var(--uc-wine);
      color: #fff;
    }
  }

  @media (max-width: 860px) {
    display: none;
  }
`;

export default function PublicNav() {
  const pathname = usePathname();

  return (
    <NavRoot>
      <Logo />
      <NavLinks>
        <Link href="/about" className={pathname === "/about" ? "active" : ""}>
          About
        </Link>
        <Link href="/services" className={pathname === "/services" ? "active" : ""}>
          Services
        </Link>
        <Link href="/projects" className={pathname?.startsWith("/projects") ? "active" : ""}>
          Portfolio
        </Link>
        <Link href="/process" className={pathname === "/process" ? "active" : ""}>
          Process
        </Link>
        <Link href="/contact" className={pathname === "/contact" ? "active" : ""}>
          Contact
        </Link>
        <Link href="/login" className="login-pill">
          Sign In
        </Link>
        <Link href="/request-a-quote">
          <Button variant="primary" size="sm">
            Start a project
          </Button>
        </Link>
      </NavLinks>
    </NavRoot>
  );
}
