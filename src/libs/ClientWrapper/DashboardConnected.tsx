"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";
import ClientWorkspaceShell from "@/layouts/ClientWorkspaceShell";

type Project={id:string;title:string;category:string;location:string;status:string;status_label:string;current_phase:string;completion_percentage:number;planned_start:string|null;target_completion:string|null};
type Update={id:string;project_id:string;report_date:string;activities:string;challenges?:string|null;safety_observations?:string|null;weather?:string|null;temperature_c?:number|null;reported_phase:string|null;reported_progress_percentage:number|null;shared_at:string;workforce?:Array<{trade_name:string;activity_description:string;headcount:number}>;materials?:Array<{name:string;unit:string;quantity:number;notes:string}>;photos:Array<{id:string;file_name:string;created_at:string}>};
type Milestone={id:string;title:string;description:string;sequence:number;status:string;planned_completion:string|null;completed_at:string|null};
const date=(value:string|null)=>value?new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"long",year:"numeric"}).format(new Date(`${value.slice(0,10)}T12:00:00`)):"Not set";
const Layout=styled.div`
  display:grid;gap:20px;max-width:1250px;
  .eyebrow{display:block;color:#7d263b;font-size:10px;font-weight:750;letter-spacing:.13em;text-transform:uppercase}
  h2{color:#10263f;font:clamp(24px,2.4vw,36px)/1.15 var(--font-serif)}h3{color:#10263f;font:20px/1.2 var(--font-serif)}
  p{color:#65717b;font-size:13px;line-height:1.55}.hero{padding:30px 34px;border-radius:10px;background:#10263f;color:#fff}
  .hero h2,.hero p{color:#fff}.hero p{opacity:.82;margin-top:8px}.hero .eyebrow{color:#e8cdd4}
  .selector{margin-top:17px;max-width:400px}select{width:100%;padding:11px 12px;border:1px solid #d5ccc8;border-radius:6px;background:#fff;color:#10263f;font-size:13px}
  .overview{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;border:1px solid #e6e1d9;border-radius:10px;background:#fffdf9;padding:18px 20px}
  .metric{padding:10px 19px;border-right:1px solid #e6e1d9}.metric:last-child{border-right:0}.metric small{display:block;color:#78828a;font-size:10px;font-weight:750;letter-spacing:.1em;text-transform:uppercase}.metric strong{display:block;margin-top:9px;color:#10263f;font:21px/1.2 var(--font-serif)}
  .progress{height:8px;border-radius:9px;background:#e8e2da;overflow:hidden;margin-top:12px}.progress span{display:block;height:100%;background:#7d263b}
  .updates{display:grid;gap:12px}.update{padding:19px 21px;border:1px solid #e6e1d9;border-radius:9px;background:#fffdf9}.update .top{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}.update small{color:#7a838b;font-size:11px}.update p{margin-top:10px;white-space:pre-wrap}.update .phase{display:inline-block;margin-top:10px;padding:5px 9px;border-radius:5px;background:#f3e7e9;color:#7d263b;font-size:11px;font-weight:700}
  .update-photos{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,240px));gap:10px;margin-top:14px}.update-photos img{display:block;width:100%;aspect-ratio:1.5;object-fit:cover;border-radius:6px;background:#e8e2da}.update-photos small{display:block;margin-top:5px;overflow-wrap:anywhere}
  .details{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:14px}.detail{padding:12px 14px;border:1px solid #e6e1d9;border-radius:7px;background:#fff}.detail strong{color:#10263f;font-size:12px}.detail p,.detail li{margin:5px 0 0;color:#65717b;font-size:12px;line-height:1.5}.detail ul{margin:5px 0 0;padding-left:18px}
  .timeline{display:grid;gap:9px;margin-top:13px}.stage{display:grid;grid-template-columns:24px minmax(0,1fr) auto;gap:12px;align-items:start;padding:13px 15px;border:1px solid #e6e1d9;border-radius:7px;background:#fffdf9}.stage .dot{width:22px;height:22px;display:grid;place-items:center;border-radius:50%;border:2px solid #b9b9b5;color:#fff;font-size:12px}.stage.done .dot{border-color:#2c6b48;background:#2c6b48}.stage.current .dot{border-color:#7d263b;background:#7d263b}.stage strong{color:#10263f;font-size:13px}.stage small{color:#65717b;font-size:10px}.stage p{margin:5px 0 0;font-size:11px}
  .empty{padding:24px;border:1px solid #e6e1d9;border-radius:9px;background:#fffdf9}.error{color:#922b40;background:#f9ecef;padding:12px;border-radius:6px}
  @media(max-width:850px){.overview{grid-template-columns:repeat(2,1fr)}.metric:nth-child(2){border-right:0}.metric:nth-child(n+3){border-top:1px solid #e6e1d9}}
  @media(max-width:520px){.hero{padding:22px 18px}.overview{grid-template-columns:1fr;padding:10px 16px}.metric{border-right:0;border-top:1px solid #e6e1d9;padding:14px 0}.metric:first-child{border-top:0}.stage{grid-template-columns:24px minmax(0,1fr)}.stage>small{grid-column:2}.update{padding:16px}.details{grid-template-columns:1fr}}
`;

export default function DashboardConnected(){
  const [name,setName]=useState("");
  const [projects,setProjects]=useState<Project[]>([]);
  const [projectId,setProjectId]=useState("");
  const [updates,setUpdates]=useState<Update[]>([]);
  const [photoUrls,setPhotoUrls]=useState<Record<string,string>>({});
  const [milestones,setMilestones]=useState<Milestone[]>([]);
  const [loading,setLoading]=useState(true);
  const [updatesLoading,setUpdatesLoading]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    (async()=>{
      try{
        const [meResponse,projectsResponse]=await Promise.all([fetch("/api/auth/me",{cache:"no-store"}),fetch("/api/projects",{cache:"no-store"})]);
        const [me,projectResult]=await Promise.all([meResponse.json(),projectsResponse.json()]);
        if(!meResponse.ok||!projectsResponse.ok)throw new Error(me.error?.message||projectResult.error?.message||"Could not load your projects.");
        if(!active)return;
        setName(me.data.fullName||"");setProjects(projectResult.data||[]);setProjectId(projectResult.data?.[0]?.id||"");
      }catch(cause){if(active)setError(cause instanceof Error?cause.message:"Could not load your projects.")}
      finally{if(active)setLoading(false)}
    })();return()=>{active=false};
  },[]);
  useEffect(()=>{
    if(!projectId){setUpdates([]);setPhotoUrls({});setMilestones([]);return}
    let active=true;setUpdatesLoading(true);
    (async()=>{
      try{
        const [response,milestoneResponse]=await Promise.all([
          fetch(`/api/projects/${projectId}/daily-reports`,{cache:"no-store"}),
          fetch(`/api/projects/${projectId}/milestones`,{cache:"no-store"}),
        ]);
        const [result,milestoneResult]=await Promise.all([response.json(),milestoneResponse.json()]);
        if(!response.ok||!milestoneResponse.ok)throw new Error(result.error?.message||milestoneResult.error?.message||"Could not load project progress.");
        const sharedUpdates=(result.data||[]) as Update[];
        if(active){setUpdates(sharedUpdates);setMilestones(milestoneResult.data||[]);setPhotoUrls({});setError("")}
        const photoRefs=sharedUpdates.flatMap(update=>update.photos.map(photo=>({reportId:update.id,photoId:photo.id}))).slice(0,24);
        void Promise.allSettled(photoRefs.map(async ref=>{
          const photoResponse=await fetch(`/api/projects/${projectId}/daily-reports/${ref.reportId}/photos?photoId=${ref.photoId}`,{cache:"no-store"});
          if(!photoResponse.ok)throw new Error("Photo unavailable");
          const photoResult=await photoResponse.json();
          return {id:ref.photoId,url:photoResult.data.url as string};
        })).then(signed=>{
          if(active)setPhotoUrls(Object.fromEntries(signed.filter((item):item is PromiseFulfilledResult<{id:string;url:string}>=>item.status==="fulfilled").map(item=>[item.value.id,item.value.url])));
        });
      }catch(cause){if(active){setError(cause instanceof Error?cause.message:"Could not load project progress.");setUpdates([]);setMilestones([])}}
      finally{if(active)setUpdatesLoading(false)}
    })();return()=>{active=false};
  },[projectId]);
  const project=projects.find(item=>item.id===projectId);
  const firstName=name.split(/\s+/).find(part=>part&&!/^(Alhaji|Dr\.?|Mr\.?|Mrs\.?|Ms\.?)$/i.test(part))||"there";
  const latestUpdate=updates[0];
  const reportedCompletion=latestUpdate?.reported_progress_percentage;
  const completion=Math.max(0,Math.min(100,Number(reportedCompletion??project?.completion_percentage)||0));
  const hasCompletion=reportedCompletion!=null||Number(project?.completion_percentage)>0;
  const currentStage=latestUpdate?.reported_phase||project?.current_phase||project?.status_label||"Planning";
  return <ClientWorkspaceShell title={`Welcome, ${firstName}.`} subtitle="Your verified project progress in one place." profileName={name} projectTitle={project?.title}>
    <Layout>
      {error&&<p className="error" role="alert">{error}</p>}
      {loading&&<div className="empty"><p>Loading your projects…</p></div>}
      {!loading&&!projects.length&&!error&&<div className="empty"><h2>No project linked yet</h2><p>Your UrbanCode project will appear here after the team grants your account access.</p></div>}
      {project&&<>
        <section className="hero"><span className="eyebrow">Client project</span><h2>{project.title}</h2><p>{project.location} · {project.category}</p>{projects.length>1&&<div className="selector"><label className="eyebrow" htmlFor="client-project">View another project</label><select id="client-project" value={projectId} onChange={event=>setProjectId(event.target.value)}>{projects.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></div>}</section>
        <section aria-label="Verified project overview" className="overview"><div className="metric"><small>Current stage</small><strong>{currentStage}</strong></div><div className="metric"><small>{reportedCompletion!=null?"Latest reported completion":"Overall completion"}</small><strong>{hasCompletion?`${completion}%`:"Not reported"}</strong>{hasCompletion&&<div className="progress" role="progressbar" aria-label="Verified completion" aria-valuenow={completion} aria-valuemin={0} aria-valuemax={100}><span style={{width:`${completion}%`}}/></div>}</div><div className="metric"><small>Project status</small><strong>{project.status_label||project.status.replaceAll("_"," ")}</strong></div><div className="metric"><small>Target completion</small><strong>{date(project.target_completion)}</strong></div></section>
        <section><span className="eyebrow">Project roadmap</span><h2>Timeline</h2><p>Completed stages are backed by verified site reports.</p><div className="timeline">{milestones.length===0&&!updatesLoading&&<div className="empty"><p>No project stages have been published yet.</p></div>}{milestones.map((stage,index)=>{const current=stage.status!=="completed"&&milestones.slice(0,index).every(previous=>previous.status==="completed");return <article key={stage.id} className={`stage ${stage.status==="completed"?"done":current?"current":""}`}><span className="dot" aria-hidden="true">{stage.status==="completed"?"✓":current?"•":""}</span><div><strong>{stage.title}</strong>{stage.description&&<p>{stage.description}</p>}</div><small>{stage.status==="completed"?"Completed":current?"Current stage":"Upcoming"}{stage.planned_completion?` · ${date(stage.planned_completion)}`:""}</small></article>})}</div></section>
        <section><span className="eyebrow">Approved project updates</span><h2>Latest site progress</h2><p>Only reports verified and shared by the UrbanCode team appear here.</p><div className="updates">
          {updatesLoading&&<div className="empty"><p>Loading updates…</p></div>}
          {!updatesLoading&&!updates.length&&<div className="empty"><p>No verified updates have been shared for this project yet.</p></div>}
          {!updatesLoading&&updates.slice(0,8).map(update=><article className="update" key={update.id}><div className="top"><h3>{update.reported_phase||"Site update"}</h3><small>{date(update.report_date)}</small></div><p>{update.activities}</p>{update.reported_progress_percentage!=null?<span className="phase">Reported progress: {update.reported_progress_percentage}%</span>:<span className="phase">Progress percentage not included in this report</span>}{!update.reported_phase&&<p>Construction phase was not included in this report.</p>}
            <div className="details">
              {(update.challenges||update.safety_observations||update.weather||update.temperature_c!=null)&&<section className="detail"><strong>Site conditions and observations</strong>{(update.weather||update.temperature_c!=null)&&<p>Weather: {[update.weather,update.temperature_c!=null?`${update.temperature_c}°C`:""].filter(Boolean).join(" · ")}</p>}{update.challenges&&<p><strong>Challenges:</strong> {update.challenges}</p>}{update.safety_observations&&<p><strong>Safety &amp; quality:</strong> {update.safety_observations}</p>}</section>}
              {!!update.workforce?.length&&<section className="detail"><strong>Workforce</strong><ul>{update.workforce.map((entry,index)=><li key={`${entry.trade_name}-${index}`}>{entry.trade_name}: {entry.headcount}{entry.activity_description?` · ${entry.activity_description}`:""}</li>)}</ul></section>}
              {!!update.materials?.length&&<section className="detail"><strong>Materials used</strong><ul>{update.materials.map((entry,index)=><li key={`${entry.name}-${index}`}>{entry.name}: {Number(entry.quantity).toLocaleString("en-NG")} {entry.unit}{entry.notes?` · ${entry.notes}`:""}</li>)}</ul></section>}
            </div>
            {update.photos.length>0&&<div className="update-photos">{update.photos.map(photo=><div key={photo.id}>{photoUrls[photo.id]?<img src={photoUrls[photo.id]} alt={photo.file_name||`Approved site photo from ${date(update.report_date)}`} loading="lazy"/>:<div className="empty"><p>Photo file missing or unavailable</p></div>}<small>{photo.file_name}</small></div>)}</div>}
          </article>)}
        </div></section>
      </>}
    </Layout>
  </ClientWorkspaceShell>;
}
