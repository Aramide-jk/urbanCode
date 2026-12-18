"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import styled from "styled-components";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Logo, Avatar, Pill } from "@/components";
import { LuBuilding2, LuCalculator, LuChevronDown, LuClipboardList, LuGlobe, LuHardHat, LuLayoutDashboard, LuMenu, LuPackage, LuRuler, LuShieldCheck, LuUsers, LuX } from "react-icons/lu";
import { useApp } from "@/hooks/Context/AppContext";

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

const ShellRoot = styled.div<{ $executive: boolean; $site: boolean }>`
  display: grid;
  grid-template-columns: ${(p) => p.$executive || p.$site ? "260px 1fr" : "240px 1fr"};
  min-height: 100vh;
  min-height: 100dvh;
  background: ${(p) => p.$executive || p.$site ? "#F7F4F0" : "#f4f6f8"};

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
`;

const Sidebar = styled.aside<{ $executive: boolean; $site: boolean; $prominent: boolean; $mobileOpen: boolean }>`
  background: var(--uc-navy);
  color: #ffffff;
  padding: ${(p) => p.$prominent ? "28px 20px 22px" : "24px 18px"};
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  min-height: 100vh;
  min-height: 100dvh;
  align-self: stretch;

  ${(p) => p.$prominent && `position: sticky; top: 0; height: 100vh; height: 100dvh; overflow-y: auto;`}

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

const NavList = styled.nav<{ $prominent: boolean }>`
  display: flex;
  flex-direction: column;
  gap: ${(p) => p.$prominent ? "7px" : "4px"};
  margin-top: ${(p) => p.$prominent ? "28px" : "0"};
`;

const NavItem = styled(Link)<{ $active: boolean; $prominent: boolean }>`
  padding: ${(p) => p.$prominent ? "15px 14px" : "10px 12px"};
  min-height: ${(p) => p.$prominent ? "56px" : "0"};
  font-size: ${(p) => p.$prominent ? "15px" : "11px"};
  color: ${(p) => (p.$active ? "#ffffff" : "#CAD3DC")};
  background: ${(p) => (p.$active ? (p.$prominent ? "#573344" : "rgba(255, 255, 255, 0.12)") : "transparent")};
  border-left: ${(p) => (p.$prominent ? "0" : p.$active ? "3px solid var(--uc-wine)" : "3px solid transparent")};
  border-radius: ${(p) => p.$prominent ? "10px" : "var(--r-xs)"};
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-weight: ${(p) => (p.$active ? "650" : "450")};
  transition: all 0.15s ease;

  &:hover {
    background: ${(p) => p.$active && p.$prominent ? "#573344" : "rgba(255, 255, 255, 0.08)"};
    color: #ffffff;
  }

  .link-content { display:flex; align-items:center; gap:12px; min-width:0; }
  .nav-icon { display:inline-flex; align-items:center; justify-content:center; width:20px; height:20px; flex:none; }
  .nav-icon svg { width:20px; height:20px; stroke-width:2; }

  .badge {
    background: ${(p) => p.$prominent ? "#8B2946" : "var(--uc-wine)"};
    color: #fff;
    font-size: ${(p) => p.$prominent ? "12px" : "9px"};
    padding: ${(p) => p.$prominent ? "0" : "1px 6px"};
    width: ${(p) => p.$prominent ? "36px" : "auto"};
    height: ${(p) => p.$prominent ? "36px" : "auto"};
    border-radius: var(--r-pill);
    font-weight: 700;
    display:inline-flex; align-items:center; justify-content:center;
  }
`;

const SidebarRule = styled.div`
  height:1px; background:rgba(255,255,255,.17); margin-top:24px;
`;

const SectionLabel = styled.div`
  margin:24px 0 7px; color:#8fa1b1; font-size:13px; font-weight:500; text-transform:uppercase;
  &:first-child { margin-top:0; }
`;

const ExecutiveProfile = styled.div`
  padding:22px 0 0; border-top:1px solid rgba(255,255,255,.17); display:flex; align-items:center; gap:12px;
  .profile-avatar > div { background:#324a60; border:0; }
  .profile-copy { flex:1; min-width:0; }
  strong { display:block; font-size:15px; font-weight:650; color:#f4f6f8; white-space:nowrap; }
  small { display:block; margin-top:3px; color:#adbac6; font-size:13px; }
  .authority { display:block; margin-top:2px; color:#8194a5; font-size:11px; }
  .chevron { width:20px; height:20px; flex:none; }
`;

const ReturnButton = styled.button`
  width:100%; margin-top:15px; padding:10px 12px; border:1px solid rgba(255,255,255,.24); border-radius:6px;
  color:#e7edf2; background:transparent; font-size:11px; cursor:pointer;
  &:hover { background:rgba(255,255,255,.08); }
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

const HeaderBar = styled.div<{ $prominent: boolean }>`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 24px;
  flex-wrap: wrap;
  gap: 16px;

  h1 {
    font-size: ${(p) => p.$prominent ? "clamp(28px,2.4vw,36px)" : "26px"};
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
  const { approvals } = useApp();
  const pendingCount = approvals.filter((item) => item.status === "pending").length;
  const executive = ["executive ceo", "super admin"].includes(roleTitle.toLowerCase());
  const siteWorkspace = roleTitle.toLowerCase().includes("site") && !executive;
  const prominent = executive || siteWorkspace;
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
  const iconFor = (href: string) => {
    if (href === "/admin/overview") return <LuLayoutDashboard />;
    if (href === "/admin/projects") return <LuBuilding2 />;
    if (href === "/admin/client-approval-gate") return <LuShieldCheck />;
    if (href === "/admin/team-permissions") return <LuUsers />;
    if (href === "/admin/portfolio-cms") return <LuGlobe />;
    if (href === "/ops/inventory") return <LuPackage />;
    if (href === "/ops/site-diary") return <LuClipboardList />;
    if (href === "/ops/drawings") return <LuRuler />;
    if (href === "/ops/qs-valuations") return <LuCalculator />;
    return null;
  };

  return (
    <ShellRoot $executive={executive} $site={siteWorkspace}>
      {mobileOpen && <MobileBackdrop type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <Sidebar id="workspace-navigation" aria-label="Workspace navigation" $executive={executive} $site={siteWorkspace} $prominent={prominent} $mobileOpen={mobileOpen}>
        <div>
          <SidebarCloseButton type="button" aria-label="Close navigation" onClick={() => { setMobileOpen(false); mobileMenuRef.current?.focus(); }}><LuX aria-hidden="true" /></SidebarCloseButton>
          <Logo light href="/" />
          {prominent ? <SidebarRule /> : <UserCard>
            <span className="role">{roleTitle}</span>
            <div className="name">{userName}</div>
            {userSubtitle && <div className="sub">{userSubtitle}</div>}
          </UserCard>}

          <NavList $prominent={prominent}>
            {links.map((link, index) => {
              const previous = links[index - 1];
              const showSection = executive && link.section && link.section !== previous?.section;
              const showSiteSection = siteWorkspace && index === 0;
              const badge = executive && link.href === "/admin/client-approval-gate" ? (pendingCount > 0 ? String(pendingCount) : undefined) : link.badge;
              return <Fragment key={link.href}>
                {(showSection || showSiteSection) && <SectionLabel>{executive ? link.section : "Site Operations"}</SectionLabel>}
                <NavItem href={link.href} onClick={() => setMobileOpen(false)} $active={pathname === link.href} $prominent={prominent}>
                  <span className="link-content">
                    {prominent ? <span className="nav-icon" aria-hidden="true">{iconFor(link.href)}</span> : link.icon && <span style={{ marginRight: "8px" }}>{link.icon}</span>}
                    <span>{link.label}</span>
                  </span>
                  {badge && <span className="badge" aria-label={`${badge} pending approvals`}>{badge}</span>}
                </NavItem>
              </Fragment>;
            })}
          </NavList>
        </div>

        {prominent ? <div>
          <ExecutiveProfile>
            <div className="profile-avatar"><Avatar name={userName} size={48} /></div>
            <div className="profile-copy"><strong>{userName}</strong><small>{roleTitle}</small><span className="authority">{userSubtitle}</span></div>
            <LuChevronDown className="chevron" aria-hidden="true" />
          </ExecutiveProfile>
          <ReturnButton type="button" onClick={() => router.push("/")}>↗ &nbsp; Return to Public Website</ReturnButton>
        </div> : <div>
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
        </div>}
      </Sidebar>

      <MainContent>
        <MobileTopBar>
          <MobileMenuButton ref={mobileMenuRef} type="button" aria-label={mobileOpen ? "Close navigation" : "Open navigation"} aria-controls="workspace-navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen((open) => !open)}>{mobileOpen ? <LuX aria-hidden="true" /> : <LuMenu aria-hidden="true" />}</MobileMenuButton>
          <span className="brand">URBAN·CODE</span><span className="role">{roleTitle}</span>
        </MobileTopBar>
        <HeaderBar $prominent={prominent}>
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
