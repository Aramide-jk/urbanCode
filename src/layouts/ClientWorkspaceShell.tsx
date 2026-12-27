"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import styled from "styled-components";
import { Logo } from "@/components";
import { FiBarChart2, FiFileText, FiMenu, FiMessageSquare, FiX } from "react-icons/fi";
import { signOutOfWorkspace } from "@/lib/auth/signout";

const Root = styled.div`
  min-height: 100vh;
  display: grid;
  grid-template-columns: 252px minmax(0, 1fr);
  background: #f7f4f0;
  @media (max-width: 900px) { grid-template-columns: 1fr; }
`;
const Side = styled.aside<{ $open: boolean }>`
  position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column;
  justify-content: space-between; padding: 28px 18px 20px; background: #112132; color: #fff;
  @media (max-width: 900px) {
    position: fixed; z-index: 21; left: 0; top: 0; width: min(270px,86vw); height: 100dvh; overflow-y:auto;
    visibility: ${(p) => p.$open ? "visible" : "hidden"};
    transform: translateX(${(p) => p.$open ? "0" : "-105%"}); transition: transform .2s ease;
    box-shadow: ${(p) => p.$open ? "16px 0 44px rgba(10,20,30,.28)" : "none"};
  }
`;
const Brand = styled.div`
  padding: 0 9px 24px; border-bottom: 1px solid rgba(255,255,255,.12);
  .rule { width: 38px; height: 2px; margin-top: 20px; background: #80223b; }
`;
const DrawerClose = styled.button`
  display:none;
  @media(max-width:900px){display:flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;margin:0 0 12px auto;border:1px solid rgba(255,255,255,.3);border-radius:7px;background:transparent;color:#fff;cursor:pointer}
  &:focus-visible{outline:2px solid #fff;outline-offset:2px}
  svg{width:21px;height:21px}
`;
const Nav = styled.nav`
  display: grid; gap: 7px; margin-top: 28px;
  a { display:flex; align-items:center; gap:13px; min-height:48px; padding:0 13px; border-radius:8px; color:#d5dde4; font-size:14px; transition:background .18s ease,color .18s ease; }
  a:hover, a[aria-current="page"] { color:#fff; background:rgba(128,34,59,.38); }
  a[aria-current="page"] { box-shadow:inset 3px 0 #a74b61; }
  svg { width:18px; height:18px; stroke-width:1.7; }
  .count { margin-left:auto; min-width:22px; height:22px; display:grid; place-items:center; border-radius:50%; background:#80223b; color:#fff; font-size:11px; font-weight:700; }
`;
const Profile = styled.div`
  border-top:1px solid rgba(255,255,255,.14); padding:18px 5px 0; display:flex; align-items:center; gap:11px;
  .avatar { width:38px; height:38px; border:1px solid rgba(255,255,255,.45); border-radius:50%; display:grid; place-items:center; color:#fff; }
  strong { display:block; font-size:12px; font-weight:650; }
  small { display:block; margin-top:3px; color:#b8c5cf; font-size:10px; }
`;
const Main = styled.main`
  min-width:0; padding:31px clamp(20px,3vw,48px) 48px; max-width:1800px; width:100%; margin:0 auto;
  @media(max-width:900px){padding:15px 16px 32px;}
`;
const Top = styled.header`
  display:flex; justify-content:space-between; align-items:flex-start; gap:18px; margin-bottom:25px;
  h1 { font-size:clamp(30px,3vw,42px); line-height:1.1; color:#112132; }
  p { margin-top:7px; color:#6b6f76; font-size:14px; }
  .actions { display:flex; gap:10px; flex-wrap:wrap; justify-content:flex-end; }
  .actions a { min-height:42px; display:inline-flex; align-items:center; gap:9px; padding:0 14px; border-radius:6px; font-size:10px; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }
  .primary { background:#80223b; color:#fff; }
  .secondary { border:1px solid #53606d; color:#112132; background:#fcfaf7; }
  svg { width:16px; height:16px; }
  @media(max-width:760px){flex-direction:column; .actions{justify-content:flex-start}.actions a{flex:1;justify-content:center}}
`;
const MenuButton = styled.button`
  display:none; border:1px solid #dcd7cf; border-radius:7px; background:#fffdf9; color:#112132; width:44px;height:44px;align-items:center;justify-content:center;
  @media(max-width:900px){display:inline-flex;}
  &:focus-visible{outline:2px solid #80223b;outline-offset:2px}
  svg{width:22px;height:22px}
`;
const MobileBar = styled.div`
  display:none;
  @media(max-width:900px){display:flex;align-items:center;gap:13px;position:sticky;top:0;z-index:19;margin:-15px -16px 20px;padding:10px 16px;min-height:66px;background:#fffdf9;border-bottom:1px solid #e6e1d9}
  strong{font-size:14px;letter-spacing:.16em;color:#112132}
`;
const Backdrop = styled.button`
  display:none;
  @media(max-width:900px){display:block;position:fixed;inset:0;z-index:20;border:0;background:rgba(10,20,30,.38)}
`;
const links = [
  { label:"Overview", href:"/client/dashboard", icon:<FiBarChart2 /> },
  { label:"Site Progress", href:"/client/gallery", icon:<FiBarChart2 /> },
  { label:"Messages", href:"/client/messages", icon:<FiMessageSquare /> },
  { label:"Documents", href:"/client/documents", icon:<FiFileText /> },
];

export default function ClientWorkspaceShell({ children, title, subtitle, actions, profileName, projectTitle }: { children:ReactNode; title:string; subtitle?:string; actions?:ReactNode; profileName?:string; projectTitle?:string }) {
  const pathname=usePathname(); const [open,setOpen]=useState(false);
  const menuRef=useRef<HTMLButtonElement>(null);
  useEffect(()=>{setOpen(false)},[pathname]);
  useEffect(()=>{
    if(!open)return;
    const close=(event:KeyboardEvent)=>{if(event.key==="Escape"){setOpen(false);menuRef.current?.focus()}};
    window.addEventListener("keydown",close);
    return()=>window.removeEventListener("keydown",close);
  },[open]);
  return <Root>
    {open&&<Backdrop type="button" aria-label="Close navigation" onClick={()=>setOpen(false)}/>}
    <Side id="client-navigation" $open={open} aria-label="Client navigation">
      <div><DrawerClose type="button" aria-label="Close navigation" onClick={()=>{setOpen(false);menuRef.current?.focus()}}><FiX aria-hidden="true"/></DrawerClose><Brand><Logo light href="/" /><div className="rule" /></Brand><Nav aria-label="Project navigation">{links.map(link=><Link key={link.href} href={link.href} aria-current={pathname===link.href?"page":undefined} onClick={()=>setOpen(false)}>{link.icon}<span>{link.label}</span></Link>)}</Nav></div>
      <div><Profile><span className="avatar" aria-hidden="true">{(profileName||"C").slice(0,1).toUpperCase()}</span><div><strong>{profileName||"Client account"}</strong><small>{projectTitle||"UrbanCode project portal"}</small></div></Profile><button type="button" onClick={async()=>{try{if(await signOutOfWorkspace()) window.location.assign("/login")}catch{window.alert("Could not sign out. Please try again.")}}} style={{width:"100%",marginTop:16,padding:10,border:"1px solid rgba(255,255,255,.35)",borderRadius:6,background:"transparent",color:"#fff",cursor:"pointer"}}>Sign out</button></div>
    </Side>
    <Main><MobileBar><MenuButton ref={menuRef} type="button" aria-label={open?"Close navigation":"Open navigation"} aria-controls="client-navigation" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?<FiX/>:<FiMenu/>}</MenuButton><strong>URBAN·CODE</strong></MobileBar><Top><div><h1>{title}</h1>{subtitle&&<p>{subtitle}</p>}</div><div className="actions">{actions}</div></Top>{children}</Main>
  </Root>;
}
