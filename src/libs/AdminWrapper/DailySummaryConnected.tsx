"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Button } from "@/components";
import { adminNavLinks, projectManagerNavLinks } from "./Overview";

type Project = { id: string; title: string; location: string };
type Report = { id: string; activities: string; challenges: string; safety_observations: string; reported_phase: string | null; reported_progress_percentage: number | null; reviewed_at: string; photo_count: number };
type Material = { material_id: string; name: string; unit: string; issued_quantity: number; consumed_quantity: number; returned_quantity: number };
type Summary = { project_id: string; project_title: string; report_date: string; as_of: string; verified_reports: Report[]; verified_report_count: number; pending_report_count: number; verified_headcount: number; material_flow: Material[]; financial_day: { commitments_ngn: number; expenses_ngn: number; payments_ngn: number; artisan_earned_ngn: number; artisan_paid_ngn: number }; open_requests_count: number; open_issue_count: number; low_stock_count: number };
const localDay = () => {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (name: string) => parts.find(item => item.type === name)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};
const money = (value: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(value) || 0);
const dateTime = (value: string) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(value));
const Page = styled.div`
  display:grid;gap:18px;max-width:1320px;color:#10263f;
  h2{font:24px/1.2 var(--font-serif);margin:0 0 7px}h3{font:18px/1.2 var(--font-serif)}
  p{color:#65717b;font-size:12px;line-height:1.55}.muted{color:#65717b}
  .filters{display:grid;grid-template-columns:minmax(220px,1fr) minmax(170px,250px) auto;gap:12px;align-items:end}
  label{display:block;margin-bottom:6px;font-size:11px;font-weight:700}select,input{width:100%;min-height:39px;padding:9px 11px;border:1px solid #d8d4cc;border-radius:5px;background:#fff;color:#10263f;font:inherit;font-size:12px}
  .card,.filters{padding:18px 20px;border:1px solid #e6e1d9;border-radius:9px;background:#fffdf9}
  .metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.metric{padding:14px 16px;border:1px solid #e6e1d9;border-radius:8px;background:#fffdf9}
  .metric small{display:block;color:#66737e;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}.metric strong{display:block;margin-top:8px;font:25px var(--font-serif)}
  .columns{display:grid;grid-template-columns:1.25fr 1fr;gap:18px}.stack{display:grid;gap:18px;align-content:start}
  .row{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #e8e3dc;font-size:12px}.row:last-child{border-bottom:0}.row strong{white-space:nowrap}
  .report{padding:13px 0;border-bottom:1px solid #e8e3dc}.report:last-child{border-bottom:0}.report small{color:#7d263b;font-size:10px}.report p{white-space:pre-wrap;margin:6px 0}
  .scroll{overflow-x:auto}table{width:100%;min-width:500px;border-collapse:collapse;font-size:11px}th{text-align:left;background:#f4f1ec;color:#65717b;text-transform:uppercase;font-size:9px}th,td{padding:10px;border-bottom:1px solid #e8e3dc}th:not(:first-child),td:not(:first-child){text-align:right}
  .error{padding:13px 16px;border-radius:6px;background:#fff0f2;color:#7d263b;font-size:12px}
  @media(max-width:900px){.columns{grid-template-columns:1fr}.metrics{grid-template-columns:repeat(2,1fr)}}
  @media(max-width:600px){.filters{grid-template-columns:1fr}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.metric strong{font-size:21px}}
`;

export default function DailySummaryConnected() {
  const [role,setRole]=useState("project_manager");const [name,setName]=useState("");
  const [projects,setProjects]=useState<Project[]>([]);const [projectId,setProjectId]=useState("");
  const [day,setDay]=useState(localDay);const [summary,setSummary]=useState<Summary|null>(null);
  const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let active=true;(async()=>{try{
      const [projectsResponse,meResponse]=await Promise.all([fetch("/api/daily-summary",{cache:"no-store"}),fetch("/api/auth/me",{cache:"no-store"})]);
      const [projectsResult,meResult]=await Promise.all([projectsResponse.json(),meResponse.json()]);
      if(!projectsResponse.ok||!meResponse.ok)throw new Error(projectsResult.error?.message||meResult.error?.message||"Could not load your projects.");
      if(active){const allowed=projectsResult.data?.projects||[];setProjects(allowed);setProjectId(allowed[0]?.id||"");setRole(meResult.data?.memberships?.[0]?.role||"project_manager");setName(meResult.data?.fullName||"");setError("")}
    }catch(cause){if(active)setError(cause instanceof Error?cause.message:"Could not load your projects.")}finally{if(active)setLoading(false)}})();return()=>{active=false};
  },[]);
  useEffect(()=>{
    if(!projectId){setSummary(null);setLoading(false);return}let active=true;setLoading(true);
    (async()=>{try{
      const response=await fetch(`/api/daily-summary?projectId=${encodeURIComponent(projectId)}&date=${day}`,{cache:"no-store"});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not load the daily summary.");
      if(active){setSummary(result.data);setError("")}
    }catch(cause){if(active){setSummary(null);setError(cause instanceof Error?cause.message:"Could not load the daily summary.")}}finally{if(active)setLoading(false)}})();return()=>{active=false};
  },[projectId,day,refresh]);
  const finance=summary?.financial_day;
  return <WorkspaceShell roleTitle={role==="super_admin"?"Super Admin":"Project Manager"} userName={name||"UrbanCode"} links={role==="super_admin"?adminNavLinks:projectManagerNavLinks} badgeLabel="Project control" headerTitle="Daily project summary" headerSubtitle="Verified activity, material movement, finance and current alerts."><Page>
    <div className="filters"><div><label htmlFor="summary-project">Project</label><select id="summary-project" value={projectId} onChange={event=>setProjectId(event.target.value)}><option value="">Select project</option>{projects.map(project=><option key={project.id} value={project.id}>{project.title} · {project.location}</option>)}</select></div><div><label htmlFor="summary-date">Report date (Nigeria)</label><input id="summary-date" type="date" value={day} onChange={event=>setDay(event.target.value)}/></div><Button type="button" variant="outline" size="sm" disabled={!projectId||loading} onClick={()=>setRefresh(value=>value+1)}>Refresh</Button></div>
    {error&&<div className="error" role="alert">{error}</div>}{loading&&<div className="card"><p>Loading project records…</p></div>}
    {!loading&&!projects.length&&!error&&<div className="card"><h2>No assigned projects</h2><p>Ask the Admin to assign you to a project.</p></div>}
    {!loading&&summary&&<><div><h2>{summary.project_title}</h2><p>{summary.report_date} · Verified reports are separate from work awaiting review.</p></div>
      <div className="metrics"><div className="metric"><small>Verified reports</small><strong>{summary.verified_report_count}</strong></div><div className="metric"><small>Verified headcount</small><strong>{summary.verified_headcount}</strong></div><div className="metric"><small>Awaiting review</small><strong>{summary.pending_report_count}</strong></div><div className="metric"><small>Approved photographs</small><strong>{summary.verified_reports.reduce((total,report)=>total+Number(report.photo_count),0)}</strong></div></div>
      <div className="columns"><section className="card"><h2>Verified site work</h2>{summary.verified_reports.length===0?<p>No site report for this date has been approved yet. Drafts and pending reports do not update official progress.</p>:summary.verified_reports.map(report=><article className="report" key={report.id}><h3>{report.reported_phase||"Site activity"}</h3><small>Approved {dateTime(report.reviewed_at)} · {report.photo_count} approved photos</small><p>{report.activities}</p>{report.challenges&&<p><strong>Challenges:</strong> {report.challenges}</p>}{report.safety_observations&&<p><strong>Safety and quality:</strong> {report.safety_observations}</p>}{report.reported_progress_percentage!=null&&<small>Reported progress: {report.reported_progress_percentage}%</small>}</article>)}</section>
        <div className="stack"><section className="card"><h2>Finance on this date</h2><p>NGN totals use effective dates. Reversals reduce totals on the correction date.</p>{finance&&[["Commitments",finance.commitments_ngn],["Expenses incurred",finance.expenses_ngn],["Payments made",finance.payments_ngn],["Verified artisan wages",finance.artisan_earned_ngn],["Artisan cash paid",finance.artisan_paid_ngn]].map(([label,value])=><div className="row" key={String(label)}><span>{label}</span><strong>{money(Number(value))}</strong></div>)}</section>
        <section className="card"><h2>Current alerts</h2><p>As of {dateTime(summary.as_of)}. These are current counts, not a historical snapshot.</p><div className="row"><span>Open material requests</span><strong>{summary.open_requests_count}</strong></div><div className="row"><span>Open site issues</span><strong>{summary.open_issue_count}</strong></div><div className="row"><span>Low stock materials</span><strong>{summary.low_stock_count}</strong></div></section></div></div>
      <section className="card"><h2>Material movement on this date</h2><p>Issuing stock, consuming it and returning unused stock are separate events.</p>{summary.material_flow.length===0?<p>No material movement was recorded for this date.</p>:<div className="scroll"><table><thead><tr><th>Material</th><th>Issued</th><th>Consumed</th><th>Returned</th></tr></thead><tbody>{summary.material_flow.map(item=><tr key={item.material_id}><td>{item.name}</td><td>{Number(item.issued_quantity)} {item.unit}</td><td>{Number(item.consumed_quantity)} {item.unit}</td><td>{Number(item.returned_quantity)} {item.unit}</td></tr>)}</tbody></table></div>}</section>
    </>}
  </Page></WorkspaceShell>;
}
