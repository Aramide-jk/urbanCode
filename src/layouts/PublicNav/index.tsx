"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiMenu, FiX } from "react-icons/fi";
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

  @media (max-width: 380px) {
    padding: 0 14px;
    small { max-width: 225px; line-height: 1.4; letter-spacing: .18em; }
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

const MenuButton = styled.button`
  display: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex: 0 0 44px;
  border: 1px solid var(--uc-line);
  border-radius: 4px;
  background: transparent;
  color: var(--uc-navy);
  cursor: pointer;
  font-size: 23px;

  &:focus-visible { outline: 2px solid var(--uc-wine); outline-offset: 3px; }
  @media (max-width: 860px) { display: inline-flex; }
`;

const MobileLinks = styled.nav<{ $open: boolean }>`
  display: none;

  @media (max-width: 860px) {
    display: ${({ $open }) => ($open ? "flex" : "none")};
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    flex-direction: column;
    max-height: calc(100dvh - 72px);
    overflow-y: auto;
    padding: 12px 20px 20px;
    background: var(--uc-paper);
    border-bottom: 1px solid var(--uc-line);
    box-shadow: 0 14px 25px rgba(9, 29, 49, .14);

    a {
      display: flex;
      align-items: center;
      min-height: 46px;
      padding: 0 12px;
      color: var(--uc-navy);
      font-size: 13px;
      font-weight: 600;
      letter-spacing: .05em;
      text-transform: uppercase;
      text-decoration: none;
      border-radius: 4px;
    }

    a:hover, a.active { color: var(--uc-wine); background: #f0e7e5; }
    a:focus-visible { outline: 2px solid var(--uc-wine); outline-offset: 2px; }
    .project-link { margin-top: 10px; justify-content: center; color: #fff; background: var(--uc-wine); }
    .project-link:hover { color: #fff; background: #681e32; }
  }
`;

const mobileLinks = [
  { href: "/about", label: "About" },
  { href: "/services", label: "Services" },
  { href: "/projects", label: "Portfolio" },
  { href: "/process", label: "Process" },
  { href: "/contact", label: "Contact" },
  { href: "/login", label: "Sign In" },
  { href: "/request-a-quote", label: "Start a project" },
];

export default function PublicNav() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => { setMenuOpen(false); }, [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  return (
    <NavRoot>
      <Logo />
      <NavLinks aria-label="Primary navigation">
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
      <MenuButton type="button" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} aria-controls="public-mobile-menu" onClick={() => setMenuOpen((open) => !open)}>
        {menuOpen ? <FiX aria-hidden="true" /> : <FiMenu aria-hidden="true" />}
      </MenuButton>
      <MobileLinks id="public-mobile-menu" aria-label="Mobile navigation" $open={menuOpen}>
        {mobileLinks.map(({ href, label }) => (
          <Link key={href} href={href} className={`${href === "/request-a-quote" ? "project-link " : ""}${href === "/projects" ? pathname?.startsWith("/projects") ? "active" : "" : pathname === href ? "active" : ""}`} onClick={() => setMenuOpen(false)}>
            {label}
          </Link>
        ))}
      </MobileLinks>
    </NavRoot>
  );
}
