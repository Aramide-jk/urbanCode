"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import styled from "styled-components";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Logo, Pill } from "@/components";
import { LuMenu, LuX } from "react-icons/lu";
import { signOutOfWorkspace } from "@/lib/auth/signout";

interface ISidebarLink {
  label: string;
  href: string;
  icon?: string;
  badge?: string;
  section?: string;
}

interface IWorkspaceShellProps {
  roleTitle: string;
  userName: string;
  userSubtitle?: string;
  roleBadgeTone?: "wine" | "blue" | "navy" | "green" | "amber";
  links: ISidebarLink[];
  headerTitle: string;
  headerSubtitle?: string;
  badgeLabel?: string;
  actions?: ReactNode;
  children: ReactNode;
}

const ShellRoot = styled.div`
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  min-height: 100vh;
  min-height: 100dvh;
  background: #f4f6f8;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
`;

const Sidebar = styled.aside<{ $mobileOpen: boolean }>`
  background: var(--uc-navy);
  color: #ffffff;
  padding: 24px 18px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  min-height: 100vh;
  min-height: 100dvh;
  align-self: stretch;

  position: sticky;
  top: 0;
  height: 100vh;
  height: 100dvh;
  overflow-y: auto;

  @media (max-width: 900px) {
    display: flex;
    position: fixed;
    z-index: 21;
    inset: 0 auto 0 0;
    width: min(280px, 86vw);
    height: 100dvh;
    overflow-y: auto;
    visibility: ${(p) => p.$mobileOpen ? "visible" : "hidden"};
    transform: translateX(${(p) => p.$mobileOpen ? "0" : "-105%"});
    transition: transform .22s ease, visibility .22s ease;
    box-shadow: ${(p) => p.$mobileOpen ? "16px 0 44px rgba(8,20,32,.28)" : "none"};
  }
`;

const UserCard = styled.div`
  padding: 12px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: var(--r-sm);
  margin: 20px 0 24px;
  border-left: 3px solid var(--uc-wine);

  .role {
    font-size: 8px;
    text-transform: uppercase;
    letter-spacing: 0.14em;
    color: #d1b8bf;
    display: block;
    font-weight: 700;
  }

  .name {
    font-size: 13px;
    font-weight: 700;
    color: #ffffff;
    margin-top: 3px;
  }

  .sub {
    font-size: 9px;
    color: #a5b3bf;
  }
`;

const NavList = styled.nav`
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const NavItem = styled(Link)<{ $active: boolean }>`
  padding: 10px 12px;
  min-height: 40px;
  font-size: 11px;
  color: ${(p) => (p.$active ? "#ffffff" : "#CAD3DC")};
  background: ${(p) => (p.$active ? "rgba(255, 255, 255, 0.12)" : "transparent")};
  border-left: ${(p) => p.$active ? "3px solid var(--uc-wine)" : "3px solid transparent"};
  border-radius: var(--r-xs);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-weight: ${(p) => (p.$active ? "650" : "450")};
  transition: all 0.15s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.08);
    color: #ffffff;
  }

  .link-content { display:flex; align-items:center; min-width:0; }

  .badge {
    background: var(--uc-wine);
    color: #fff;
    font-size: 9px;
    padding: 1px 6px;
    border-radius: var(--r-pill);
    font-weight: 700;
    display:inline-flex; align-items:center; justify-content:center;
  }
`;

const MobileBackdrop = styled.button`
  display:none;
  @media(max-width:900px){display:block;position:fixed;inset:0;z-index:20;border:0;background:rgba(9,22,34,.42)}
`;

const MobileMenuButton = styled.button`
  display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;border:1px solid var(--uc-line);border-radius:7px;background:var(--uc-paper);color:var(--uc-navy);cursor:pointer;
  &:focus-visible{outline:2px solid var(--uc-wine);outline-offset:2px}
  svg{width:20px;height:20px}
`;

const SidebarCloseButton = styled.button`
  display:none;
  @media(max-width:900px){
    display:inline-flex;align-items:center;justify-content:center;align-self:flex-end;
    width:36px;height:36px;margin:0 0 10px auto;border:1px solid rgba(255,255,255,.35);
    border-radius:6px;background:transparent;color:#fff;cursor:pointer;
  }
  &:focus-visible{outline:2px solid #fff;outline-offset:2px}
  svg{width:20px;height:20px}
`;

const MobileTopBar = styled.div`
  display:none;
  @media(max-width:900px){
    display:flex;align-items:center;gap:13px;position:sticky;top:0;z-index:19;
    min-height:66px;margin:-20px -16px 20px;padding:10px 16px;
    background:var(--uc-paper);border-bottom:1px solid var(--uc-line);
    .brand{font-size:14px;font-weight:800;letter-spacing:.16em;color:var(--uc-navy)}
    .role{margin-left:auto;font-size:10px;font-weight:700;color:var(--uc-grey);text-align:right}
  }
`;

const MainContent = styled.main`
  padding: 32px 40px;
  min-width: 0;
  max-width: 100%;
  overflow-y: auto;

  @media (max-width: 900px) {
    padding: 20px 16px;
  }
`;

const HeaderBar = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 24px;
  flex-wrap: wrap;
  gap: 16px;

  h1 {
    font-size: 26px;
    margin: 4px 0 2px;
  }

  p {
    font-size: 12px;
    color: var(--uc-grey);
  }
`;

export default function WorkspaceShell({
  roleTitle,
  userName,
  userSubtitle,
  links,
  headerTitle,
  headerSubtitle,
  badgeLabel,
  actions,
  children,
}: IWorkspaceShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLButtonElement>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const executive = ["executive ceo", "super admin"].includes(roleTitle.toLowerCase());
  useEffect(() => {
    if (!executive) return;
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/projects?view=approval_count", { cache: "no-store" });
        if (!response.ok) throw new Error("Approval count unavailable");
        const result = await response.json() as { data?: { count?: number } };
        if (active) setPendingCount(Math.max(0, Number(result.data?.count ?? 0)));
      } catch { if (active) setPendingCount(0); }
    };
    void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("urbancode:approvals-changed", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("urbancode:approvals-changed", refresh);
    };
  }, [executive, pathname]);
  useEffect(() => { setMobileOpen(false); }, [pathname]);
  useEffect(() => {
    if (!mobileOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
        mobileMenuRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [mobileOpen]);
  return (
    <ShellRoot>
      {mobileOpen && <MobileBackdrop type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <Sidebar id="workspace-navigation" aria-label="Workspace navigation" $mobileOpen={mobileOpen}>
        <div>
          <SidebarCloseButton type="button" aria-label="Close navigation" onClick={() => { setMobileOpen(false); mobileMenuRef.current?.focus(); }}><LuX aria-hidden="true" /></SidebarCloseButton>
          <Logo light href="/" />
          <UserCard>
            <span className="role">{roleTitle}</span>
            <div className="name">{userName}</div>
            {userSubtitle && <div className="sub">{userSubtitle}</div>}
          </UserCard>

          <NavList>
            {links.map((link) => {
              const badge = executive && link.href === "/admin/client-approval-gate" ? (pendingCount > 0 ? String(pendingCount) : undefined) : link.badge;
              return <NavItem key={link.href} href={link.href} onClick={() => setMobileOpen(false)} $active={pathname === link.href}>
                  <span className="link-content">
                    {link.icon && <span style={{ marginRight: "8px" }}>{link.icon}</span>}
                    <span>{link.label}</span>
                  </span>
                  {badge && <span className="badge" aria-label={`${badge} pending approvals`}>{badge}</span>}
                </NavItem>;
            })}
          </NavList>
        </div>

        <div>
          <button type="button" onClick={async () => { try { if (await signOutOfWorkspace()) router.replace("/login"); } catch { window.alert("Could not sign out. Please try again."); } }} style={{background:"transparent",border:"1px solid rgba(255,255,255,.25)",color:"#fff",padding:"8px 12px",width:"100%",borderRadius:4,fontSize:10,cursor:"pointer",marginBottom:8}}>Sign out</button>
          <button
            onClick={() => router.push("/")}
            style={{
              background: "transparent",
              border: "1px solid rgba(255, 255, 255, 0.25)",
              color: "#fff",
              padding: "8px 12px",
              width: "100%",
              borderRadius: "4px",
              fontSize: "10px",
              cursor: "pointer",
              textTransform: "uppercase",
              letterSpacing: "0.1em",
            }}
          >
            ← Return to Public Website
          </button>
        </div>
      </Sidebar>

      <MainContent>
        <MobileTopBar>
          <MobileMenuButton ref={mobileMenuRef} type="button" aria-label={mobileOpen ? "Close navigation" : "Open navigation"} aria-controls="workspace-navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen((open) => !open)}>{mobileOpen ? <LuX aria-hidden="true" /> : <LuMenu aria-hidden="true" />}</MobileMenuButton>
          <span className="brand">URBAN·CODE</span><span className="role">{roleTitle}</span>
        </MobileTopBar>
        <HeaderBar>
          <div>
            {badgeLabel && <Pill tone="wine">{badgeLabel}</Pill>}
            <h1>{headerTitle}</h1>
            {headerSubtitle && <p>{headerSubtitle}</p>}
          </div>
          {actions && <div>{actions}</div>}
        </HeaderBar>

        {children}
      </MainContent>
    </ShellRoot>
  );
}
