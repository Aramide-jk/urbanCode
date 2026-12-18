"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styled from "styled-components";
import ClientWorkspaceShell from "@/layouts/ClientWorkspaceShell";
import { WorkspaceShell } from "@/layouts";
import { adminNavLinks, projectManagerNavLinks } from "@/libs/AdminWrapper/Overview";

type Project={id:string;title:string};
type Message={id:string;project_id:string;author_membership_id:string;sender_name:string;body:string;created_at:string};
const time=(value:string)=>new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"short",hour:"numeric",minute:"2-digit"}).format(new Date(value));
const Layout=styled.div`
  display:grid;gap:15px;max-width:1000px;height:min(750px,calc(100vh - 180px));min-height:450px;
  label{display:block;color:#10263f;font-size:11px;font-weight:700;margin-bottom:6px}select,textarea{width:100%;padding:11px 12px;border:1px solid #dcd7cf;border-radius:6px;background:#fff;color:#10263f;font:inherit;font-size:13px}
  .selector{max-width:460px}.panel{min-height:0;display:grid;grid-template-rows:auto minmax(0,1fr) auto;overflow:hidden;border:1px solid #e6e1d9;border-radius:9px;background:#fffdf9}
  .heading{padding:16px 19px;border-bottom:1px solid #e6e1d9}.heading strong{display:block;color:#10263f;font-size:15px}.heading small{display:block;color:#74808a;font-size:11px;margin-top:3px}
  .stream{overflow:auto;display:flex;flex-direction:column;gap:11px;padding:17px 18px}.bubble{max-width:min(82%,620px);padding:11px 13px;border:1px solid #e4ded7;border-radius:9px;background:#fff;align-self:flex-start}
  .bubble.own{align-self:flex-end;background:#f3e7e9;border-color:#e5cbd2}.bubble strong{display:block;color:#10263f;font-size:11px}.bubble p{white-space:pre-wrap;overflow-wrap:anywhere;margin:5px 0;color:#273746;font-size:13px;line-height:1.55}.bubble small{color:#74808a;font-size:10px}
  .composer{padding:12px 15px;border-top:1px solid #e6e1d9}.composer textarea{min-height:70px;max-height:160px;resize:vertical}.actions{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:8px}.actions small{color:#74808a;font-size:10px}
  button{border:1px solid #7d263b;border-radius:5px;background:#7d263b;color:#fff;padding:9px 15px;font-size:11px;font-weight:750;cursor:pointer}button:disabled{opacity:.55;cursor:not-allowed}.refresh{background:#fff;color:#7d263b}
  .notice{color:#922b40;background:#f9ecef;padding:10px 12px;border-radius:6px;font-size:12px}.empty{padding:18px;color:#74808a;font-size:12px}
  @media(max-width:600px){height:calc(100dvh - 230px);min-height:390px;.bubble{max-width:92%}.actions{align-items:stretch;flex-direction:column}.actions>div{justify-content:flex-end}.actions button{min-height:44px}}
`;

export default function ChatConnected({internal=false}:{internal?:boolean}){
  const [name,setName]=useState("");const [membershipId,setMembershipId]=useState("");
  const [role,setRole]=useState("");
  const [projects,setProjects]=useState<Project[]>([]);const [projectId,setProjectId]=useState("");
  const [messages,setMessages]=useState<Message[]>([]);const [draft,setDraft]=useState("");
  const [requestKey,setRequestKey]=useState(()=>crypto.randomUUID());
  const attemptedBody=useRef<string|null>(null);
  const selectedProject=useRef("");
  const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");
  const load=useCallback(async(id:string)=>{
    if(!id){setMessages([]);setLoading(false);return}
    setLoading(true);
    try{
      const response=await fetch(`/api/messages?projectId=${encodeURIComponent(id)}`,{cache:"no-store"});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not load messages.");
      if(selectedProject.current!==id)return;
      setMessages((result.data||[]).reverse());setNotice("");
    }catch(error){if(selectedProject.current===id)setNotice(error instanceof Error?error.message:"Could not load messages.")}
    finally{if(selectedProject.current===id)setLoading(false)}
  },[]);
  useEffect(()=>{
    let active=true;
    (async()=>{
      try{
        const [meResponse,projectsResponse]=await Promise.all([fetch("/api/auth/me",{cache:"no-store"}),fetch("/api/projects",{cache:"no-store"})]);
        const [me,projectResult]=await Promise.all([meResponse.json(),projectsResponse.json()]);
        if(!meResponse.ok||!projectsResponse.ok)throw new Error(me.error?.message||projectResult.error?.message||"Could not open project messages.");
        if(!active)return;setName(me.data.fullName||"");setMembershipId(me.data.memberships?.[0]?.id||"");setRole(me.data.memberships?.[0]?.role||"");setProjects(projectResult.data||[]);setProjectId(projectResult.data?.[0]?.id||"");
      }catch(error){if(active){setNotice(error instanceof Error?error.message:"Could not open project messages.");setLoading(false)}}
    })();return()=>{active=false};
  },[]);
  useEffect(()=>{selectedProject.current=projectId;setMessages([]);void load(projectId)},[projectId,load]);
  useEffect(()=>{if(!projectId)return;const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void load(projectId)},30000);return()=>window.clearInterval(timer)},[projectId,load]);
  const send=async(event:React.FormEvent)=>{
    event.preventDefault();if(!draft.trim()||!projectId)return;setBusy(true);setNotice("");attemptedBody.current=draft.trim();
    try{
      const response=await fetch("/api/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId,body:draft.trim(),idempotencyKey:requestKey})});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not send message.");
      setDraft("");attemptedBody.current=null;setRequestKey(crypto.randomUUID());await load(projectId);
    }catch(error){setNotice(error instanceof Error?error.message:"Could not send message. Your draft is still here.")}
    finally{setBusy(false)}
  };
  const content=<Layout>
    {notice&&<div className="notice" role="alert">{notice}</div>}
    {projects.length>1&&<div className="selector"><label htmlFor="message-project">Project</label><select id="message-project" value={projectId} onChange={event=>setProjectId(event.target.value)}>{projects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}</select></div>}
    <section className="panel" aria-label="Project conversation"><div className="heading"><strong>{projects.find(project=>project.id===projectId)?.title||"Project conversation"}</strong><small>{internal?"Client-facing conversation. Keep internal notes elsewhere.":"Visible to assigned project members."} Refreshes while this page is open.</small></div>
      <div className="stream" aria-live="polite">{loading&&<p className="empty">Loading messages…</p>}{!loading&&!projectId&&<p className="empty">No project is linked to this account yet.</p>}{!loading&&projectId&&!messages.length&&<p className="empty">No messages yet. Send the first project message below.</p>}{messages.map(message=><article className={`bubble ${message.author_membership_id===membershipId?"own":""}`} key={message.id}><strong>{message.author_membership_id===membershipId?"You":message.sender_name}</strong><p>{message.body}</p><small>{time(message.created_at)}</small></article>)}</div>
      <form className="composer" onSubmit={send}><label htmlFor="message-body">Message</label><textarea id="message-body" maxLength={4000} value={draft} onChange={event=>{if(attemptedBody.current!==null&&event.target.value.trim()!==attemptedBody.current){setRequestKey(crypto.randomUUID());attemptedBody.current=null}setDraft(event.target.value)}} placeholder="Write a project message…" disabled={!projectId||busy}/><div className="actions"><small>Messages cannot be edited after sending.</small><div style={{display:"flex",gap:8}}><button className="refresh" type="button" onClick={()=>void load(projectId)} disabled={!projectId||loading}>Refresh</button><button type="submit" disabled={!projectId||!draft.trim()||busy}>{busy?"Sending…":"Send message"}</button></div></div></form>
    </section>
  </Layout>;
  return internal?<WorkspaceShell roleTitle={role==="super_admin"?"Super Admin":"Project Manager"} userName={name||"UrbanCode"} links={role==="super_admin"?adminNavLinks:projectManagerNavLinks} badgeLabel="Management" headerTitle="Project Messages" headerSubtitle="Reply to clients in their assigned project conversation.">{content}</WorkspaceShell>
    :<ClientWorkspaceShell title="Messages" subtitle="A shared conversation with your UrbanCode project team." profileName={name} projectTitle={projects.find(project=>project.id===projectId)?.title}>{content}</ClientWorkspaceShell>;
}
