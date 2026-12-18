"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";
import ClientWorkspaceShell from "@/layouts/ClientWorkspaceShell";

type Project={id:string;title:string};
type Revision={id:string;revision_number:number;revision_note:string;file_name:string;content_type:string;status:string;client_visible:boolean;shared_at:string|null;uploaded_at:string|null};
type Document={id:string;project_id:string;title:string;document_type:string;document_revisions:Revision[]};
const label=(value:string)=>value.replaceAll("_"," ").replace(/\b\w/g,letter=>letter.toUpperCase());
const date=(value:string|null)=>value?new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"long",year:"numeric"}).format(new Date(value)):"Not recorded";
const Layout=styled.div`
  display:grid;gap:20px;max-width:1250px;h2{color:#10263f;font:24px/1.2 var(--font-serif)}p{color:#65717b;font-size:13px;line-height:1.55}
  .selector{max-width:420px;padding:17px 19px;border:1px solid #e6e1d9;border-radius:8px;background:#fffdf9}
  label{display:block;color:#10263f;font-size:11px;font-weight:700;margin-bottom:7px}select{width:100%;padding:11px;border:1px solid #dcd7cf;border-radius:6px;background:#fff;color:#10263f}
  .list{display:grid;gap:12px}.card{padding:18px 20px;border:1px solid #e6e1d9;border-radius:9px;background:#fffdf9}
  .top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}.top small{color:#7d263b;font-size:10px;font-weight:750;letter-spacing:.08em;text-transform:uppercase}
  .card h3{margin:5px 0;color:#10263f;font:20px/1.25 var(--font-serif);overflow-wrap:anywhere}.revision{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-top:1px solid #e6e1d9;flex-wrap:wrap}
  .revision>div{min-width:0}.revision strong{display:block;color:#10263f;font-size:12px;overflow-wrap:anywhere}.revision small{display:block;margin-top:3px;color:#77818a;font-size:11px;overflow-wrap:anywhere}
  button,.open{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:8px 12px;border:1px solid #7d263b;border-radius:5px;background:#fff;color:#7d263b;font-size:11px;font-weight:700;cursor:pointer}
  button:disabled{opacity:.55;cursor:not-allowed}.open{background:#7d263b;color:#fff}.empty{padding:25px;border:1px solid #e6e1d9;border-radius:9px;background:#fffdf9}.error{color:#922b40;background:#f9ecef;padding:12px;border-radius:6px}
`;

export default function DocumentsConnected(){
  const [name,setName]=useState("");
  const [projects,setProjects]=useState<Project[]>([]);
  const [projectId,setProjectId]=useState("");
  const [documents,setDocuments]=useState<Document[]>([]);
  const [links,setLinks]=useState<Record<string,{url:string;expiresAt:number}>>({});
  const [loading,setLoading]=useState(true);
  const [busyId,setBusyId]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    (async()=>{
      try{
        const [meResponse,projectsResponse]=await Promise.all([fetch("/api/auth/me",{cache:"no-store"}),fetch("/api/projects",{cache:"no-store"})]);
        const [me,projectResult]=await Promise.all([meResponse.json(),projectsResponse.json()]);
        if(!meResponse.ok||!projectsResponse.ok)throw new Error(me.error?.message||projectResult.error?.message||"Could not load your projects.");
        if(!active)return;setName(me.data.fullName||"");setProjects(projectResult.data||[]);setProjectId(projectResult.data?.[0]?.id||"");
      }catch(cause){if(active){setError(cause instanceof Error?cause.message:"Could not load your projects.");setLoading(false)}}
    })();return()=>{active=false};
  },[]);
  useEffect(()=>{
    if(!projectId){setLoading(false);setDocuments([]);return}
    let active=true;setLoading(true);setLinks({});
    (async()=>{
      try{
        const response=await fetch(`/api/projects/${projectId}?view=documents`,{cache:"no-store"});
        const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not load documents.");
        if(active){setDocuments(result.data||[]);setError("")}
      }catch(cause){if(active){setDocuments([]);setError(cause instanceof Error?cause.message:"Could not load documents.")}}
      finally{if(active)setLoading(false)}
    })();return()=>{active=false};
  },[projectId]);
  const getLink=async(revisionId:string)=>{
    setBusyId(revisionId);setError("");
    try{
      const response=await fetch(`/api/projects/${projectId}?view=document_file&revisionId=${revisionId}`,{cache:"no-store"});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"This document is unavailable.");
      setLinks(current=>({...current,[revisionId]:{url:result.data.url,expiresAt:Date.now()+50000}}));
    }catch(cause){setError(cause instanceof Error?cause.message:"This document is unavailable.")}
    finally{setBusyId("")}
  };
  const visible=documents.map(document=>({...document,document_revisions:document.document_revisions.filter(revision=>revision.status==="approved"&&revision.client_visible&&revision.uploaded_at)})).filter(document=>document.document_revisions.length);
  return <ClientWorkspaceShell title="Project documents" subtitle="Approved drawings and documents shared with your project." profileName={name} projectTitle={projects.find(item=>item.id===projectId)?.title}>
    <Layout>
      {error&&<p className="error" role="alert">{error}</p>}
      {projects.length>1&&<div className="selector"><label htmlFor="document-project">Project</label><select id="document-project" value={projectId} onChange={event=>setProjectId(event.target.value)}>{projects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}</select></div>}
      {loading&&<div className="empty"><p>Loading documents…</p></div>}
      {!loading&&!projects.length&&!error&&<div className="empty"><h2>No project linked yet</h2><p>Your documents will appear when the team grants your account project access.</p></div>}
      {!loading&&projects.length>0&&visible.length===0&&<div className="empty"><h2>No shared documents yet</h2><p>Approved documents will appear when UrbanCode shares them with you.</p></div>}
      {visible.length>0&&<div className="list">{visible.map(document=><article className="card" key={document.id}><div className="top"><div><small>{label(document.document_type)}</small><h3>{document.title}</h3></div><small>{document.document_revisions.length} shared revision{document.document_revisions.length===1?"":"s"}</small></div>
        {[...document.document_revisions].sort((a,b)=>b.revision_number-a.revision_number).map(revision=><div className="revision" key={revision.id}><div><strong>Revision {revision.revision_number} · {revision.file_name}</strong><small>Shared {date(revision.shared_at)}{revision.revision_note?` · ${revision.revision_note}`:""}</small></div>{links[revision.id]&&links[revision.id].expiresAt>Date.now()?<a className="open" href={links[revision.id].url} target="_blank" rel="noopener noreferrer">Open document</a>:<button type="button" disabled={busyId===revision.id} onClick={()=>void getLink(revision.id)}>{busyId===revision.id?"Preparing…":"Get secure link"}</button>}</div>)}
      </article>)}</div>}
    </Layout>
  </ClientWorkspaceShell>;
}
