"use client";

import { useEffect, useMemo, useState } from "react";
import styled from "styled-components";
import ClientWorkspaceShell from "@/layouts/ClientWorkspaceShell";

type Project={id:string;title:string};
type Photo={id:string;file_name:string;created_at:string};
type Update={id:string;project_id:string;report_date:string;activities:string;reported_phase:string|null;photos:Photo[]};
type VisiblePhoto={id:string;reportId:string;fileName:string;date:string;phase:string;activities:string;url:string|null};
const date=(value:string)=>new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"long",year:"numeric"}).format(new Date(`${value.slice(0,10)}T12:00:00`));
const Layout=styled.div`
  display:grid;gap:20px;max-width:1250px;h2{color:#10263f;font:24px/1.2 var(--font-serif)}p{color:#65717b;font-size:13px;line-height:1.55}
  .selector{max-width:420px;padding:17px 19px;border:1px solid #e6e1d9;border-radius:8px;background:#fffdf9}
  label{display:block;color:#10263f;font-size:11px;font-weight:700;margin-bottom:7px}select{width:100%;padding:11px;border:1px solid #dcd7cf;border-radius:6px;background:#fff;color:#10263f}
  .gallery{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.card{overflow:hidden;border:1px solid #e6e1d9;border-radius:9px;background:#fffdf9}
  .photo{width:100%;aspect-ratio:1.45;object-fit:cover;display:block;background:#e8e2da}.missing{display:grid;place-items:center;color:#65717b;font-size:12px;padding:20px}
  .body{padding:14px 16px}.body small{display:block;color:#7d263b;font-size:10px;font-weight:750;text-transform:uppercase;letter-spacing:.08em}.body h3{margin:6px 0;color:#10263f;font:18px/1.25 var(--font-serif)}.body p{margin:0}
  .empty{padding:25px;border:1px solid #e6e1d9;border-radius:9px;background:#fffdf9}.error{color:#922b40;background:#f9ecef;padding:12px;border-radius:6px}
  @media(max-width:850px){.gallery{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:560px){.gallery{grid-template-columns:1fr}}
`;

export default function GalleryConnected(){
  const [name,setName]=useState("");
  const [projects,setProjects]=useState<Project[]>([]);
  const [projectId,setProjectId]=useState("");
  const [updates,setUpdates]=useState<Update[]>([]);
  const [urls,setUrls]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(true);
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
    if(!projectId){setLoading(false);setUpdates([]);return}
    let active=true;setLoading(true);setUrls({});
    (async()=>{
      try{
        const response=await fetch(`/api/projects/${projectId}/daily-reports`,{cache:"no-store"});
        const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not load site progress.");
        const shared=(result.data||[]) as Update[];
        if(!active)return;setUpdates(shared);setError("");setLoading(false);
        const photoRefs=shared.flatMap(update=>update.photos.map(photo=>({reportId:update.id,photoId:photo.id}))).slice(0,60);
        const signed=await Promise.allSettled(photoRefs.map(async ref=>{
          const result=await fetch(`/api/projects/${projectId}/daily-reports/${ref.reportId}/photos?photoId=${ref.photoId}`,{cache:"no-store"});
          if(!result.ok)throw new Error("Photo unavailable");
          const body=await result.json();return {id:ref.photoId,url:body.data.url as string};
        }));
        if(active)setUrls(Object.fromEntries(signed.filter((item):item is PromiseFulfilledResult<{id:string;url:string}>=>item.status==="fulfilled").map(item=>[item.value.id,item.value.url])));
      }catch(cause){if(active){setError(cause instanceof Error?cause.message:"Could not load site progress.");setUpdates([]);setLoading(false)}}
    })();return()=>{active=false};
  },[projectId]);
  const visible=useMemo<VisiblePhoto[]>(()=>updates.flatMap(update=>update.photos.map(photo=>({id:photo.id,reportId:update.id,fileName:photo.file_name,date:update.report_date,phase:update.reported_phase||"Site progress",activities:update.activities,url:urls[photo.id]||null}))).slice(0,60),[updates,urls]);
  return <ClientWorkspaceShell title="Site progress" subtitle="Photographs from approved updates shared by the UrbanCode team." profileName={name} projectTitle={projects.find(item=>item.id===projectId)?.title}>
    <Layout>
      {error&&<p className="error" role="alert">{error}</p>}
      {projects.length>1&&<div className="selector"><label htmlFor="gallery-project">Project</label><select id="gallery-project" value={projectId} onChange={event=>setProjectId(event.target.value)}>{projects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}</select></div>}
      {loading&&<div className="empty"><p>Loading site photographs…</p></div>}
      {!loading&&!projects.length&&!error&&<div className="empty"><h2>No project linked yet</h2><p>Your project will appear here after the team grants your account access.</p></div>}
      {!loading&&projects.length>0&&visible.length===0&&<div className="empty"><h2>No photographs shared yet</h2><p>Approved site photos will appear after the team publishes them to your project.</p></div>}
      {visible.length>0&&<div className="gallery">{visible.map(photo=><article className="card" key={photo.id}>{photo.url?<img className="photo" src={photo.url} alt={`${photo.phase}, ${date(photo.date)}`} loading="lazy"/>:<div className="photo missing">Photograph loading or unavailable</div>}<div className="body"><small>{date(photo.date)} · Approved update</small><h3>{photo.phase}</h3><p>{photo.activities}</p></div></article>)}</div>}
    </Layout>
  </ClientWorkspaceShell>;
}
