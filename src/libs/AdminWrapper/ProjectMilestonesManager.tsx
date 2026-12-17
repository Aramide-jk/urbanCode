"use client";

import { useCallback, useEffect, useState } from "react";
import styled from "styled-components";
import { Button, Card } from "@/components";

type Milestone={id:string;title:string;description:string;sequence:number;status:string;planned_start:string|null;planned_completion:string|null;completed_at:string|null;evidence_report_id:string|null;updated_at:string};
type Report={id:string;report_date:string;activities:string;status:string};
const Layout=styled(Card)`
  grid-column:1/-1;padding:20px 23px;h2{color:#10263f;font:24px/1.2 var(--font-serif);margin:0 0 5px}
  p{color:#65717b;font-size:12px;line-height:1.5}.grid{display:grid;grid-template-columns:minmax(240px,380px) minmax(0,1fr);gap:25px;margin-top:18px}
  label{display:block;margin:11px 0 5px;color:#10263f;font-size:11px;font-weight:700}
  input,textarea,select{width:100%;padding:10px 11px;border:1px solid #d8d4cc;border-radius:5px;background:#fff;color:#182737;font:inherit;font-size:12px}
  textarea{min-height:70px;resize:vertical}.dates{display:grid;grid-template-columns:1fr 1fr;gap:10px}.actions{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap}
  .list{display:grid;gap:9px}.item{padding:13px 15px;border:1px solid #e6e1d9;border-radius:7px;background:#fff}
  .item header{display:flex;align-items:start;justify-content:space-between;gap:12px}.item strong{color:#10263f;font-size:13px}.item small{color:#6d7781;font-size:11px}
  .item p{margin:7px 0}.item .actions{margin-top:10px}.notice{padding:10px 12px;margin-top:12px;background:#f8ecef;color:#7d263b;border-radius:5px;font-size:12px}
  @media(max-width:780px){.grid{grid-template-columns:1fr}.dates{grid-template-columns:1fr}}
`;
const friendlyDate=(value:string|null)=>value?new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"short",year:"numeric"}).format(new Date(`${value.slice(0,10)}T12:00:00`)):"No date";

export default function ProjectMilestonesManager({projectId,projectTitle,onClose}:{projectId:string;projectTitle:string;onClose:()=>void}){
  const [milestones,setMilestones]=useState<Milestone[]>([]);
  const [reports,setReports]=useState<Report[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [editing,setEditing]=useState<Milestone|null>(null);
  const [title,setTitle]=useState("");const [description,setDescription]=useState("");
  const [plannedStart,setPlannedStart]=useState("");const [plannedCompletion,setPlannedCompletion]=useState("");
  const [evidence,setEvidence]=useState<Record<string,string>>({});
  const load=useCallback(async()=>{
    setLoading(true);
    try{
      const [milestoneResponse,reportResponse]=await Promise.all([
        fetch(`/api/projects/${projectId}/milestones`,{cache:"no-store"}),
        fetch(`/api/projects/${projectId}/daily-reports`,{cache:"no-store"}),
      ]);
      const [milestoneResult,reportResult]=await Promise.all([milestoneResponse.json(),reportResponse.json()]);
      if(!milestoneResponse.ok||!reportResponse.ok)throw new Error(milestoneResult.error?.message||reportResult.error?.message||"Could not load project timeline.");
      setMilestones(milestoneResult.data||[]);setReports((reportResult.data||[]).filter((item:Report)=>item.status==="approved"));
    }catch(error){setNotice(error instanceof Error?error.message:"Could not load project timeline.")}
    finally{setLoading(false)}
  },[projectId]);
  useEffect(()=>{void load()},[load]);
  const reset=()=>{setEditing(null);setTitle("");setDescription("");setPlannedStart("");setPlannedCompletion("")};
  const edit=(item:Milestone)=>{setEditing(item);setTitle(item.title);setDescription(item.description);setPlannedStart(item.planned_start||"");setPlannedCompletion(item.planned_completion||"")};
  const save=async(event:React.FormEvent)=>{
    event.preventDefault();setBusy(true);setNotice("");
    try{
      const response=await fetch(`/api/projects/${projectId}/milestones`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
        action:"save",milestoneId:editing?.id||null,title,description,plannedStart:plannedStart||null,
        plannedCompletion:plannedCompletion||null,expectedUpdatedAt:editing?.updated_at||null,
      })});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not save milestone.");
      reset();await load();setNotice(editing?"Milestone plan updated.":"Milestone added.");
    }catch(error){setNotice(error instanceof Error?error.message:"Could not save milestone.")}
    finally{setBusy(false)}
  };
  const complete=async(item:Milestone)=>{
    const evidenceReportId=evidence[item.id];if(!evidenceReportId){setNotice("Choose an approved report as evidence first.");return}
    setBusy(true);setNotice("");
    try{
      const response=await fetch(`/api/projects/${projectId}/milestones`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
        action:"complete",milestoneId:item.id,evidenceReportId,expectedUpdatedAt:item.updated_at,
      })});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not complete milestone.");
      await load();setNotice("Milestone completion recorded with verified report evidence.");
    }catch(error){setNotice(error instanceof Error?error.message:"Could not complete milestone.")}
    finally{setBusy(false)}
  };
  return <Layout><div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"start"}}><div><h2>{projectTitle} timeline</h2><p>Plan stages and link completion to an approved site report.</p></div><Button type="button" variant="outline" size="sm" onClick={onClose}>Close</Button></div>
    {notice&&<div className="notice" role="status">{notice}</div>}
    <div className="grid"><form onSubmit={save}><h2 style={{fontSize:19}}>{editing?"Edit milestone":"Add milestone"}</h2>
      <label htmlFor="milestone-title">Stage title</label><input id="milestone-title" required minLength={2} maxLength={160} value={title} onChange={event=>setTitle(event.target.value)}/>
      <label htmlFor="milestone-description">Description</label><textarea id="milestone-description" maxLength={3000} value={description} onChange={event=>setDescription(event.target.value)}/>
      <div className="dates"><div><label htmlFor="milestone-start">Planned start</label><input id="milestone-start" type="date" value={plannedStart} onChange={event=>setPlannedStart(event.target.value)}/></div><div><label htmlFor="milestone-completion">Planned completion</label><input id="milestone-completion" type="date" value={plannedCompletion} onChange={event=>setPlannedCompletion(event.target.value)}/></div></div>
      <div className="actions"><Button type="submit" variant="primary" size="sm" disabled={busy}>{busy?"Saving…":editing?"Save correction":"Add stage"}</Button>{editing&&<Button type="button" variant="outline" size="sm" onClick={reset}>Cancel edit</Button>}</div>
    </form><div className="list" aria-label="Project milestones">{loading&&<p>Loading milestones…</p>}{!loading&&!milestones.length&&<p>No stages planned yet.</p>}
      {milestones.map(item=><article className="item" key={item.id}><header><div><strong>{item.sequence}. {item.title}</strong><small style={{display:"block",marginTop:4}}>{friendlyDate(item.planned_start)} – {friendlyDate(item.planned_completion)}</small></div><small>{item.status.replaceAll("_"," ")}</small></header>{item.description&&<p>{item.description}</p>}
        <div className="actions"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>edit(item)}>Edit plan</Button>{item.status!=="completed"&&<><select aria-label={`Approved report evidence for ${item.title}`} value={evidence[item.id]||""} onChange={event=>setEvidence(current=>({...current,[item.id]:event.target.value}))} style={{maxWidth:280}}><option value="">Select approved report</option>{reports.map(report=><option key={report.id} value={report.id}>{friendlyDate(report.report_date)} · {report.activities.slice(0,55)}</option>)}</select><Button type="button" variant="primary" size="sm" disabled={busy||!evidence[item.id]} onClick={()=>void complete(item)}>Mark complete</Button></>}</div>
      </article>)}
    </div></div>
  </Layout>;
}
