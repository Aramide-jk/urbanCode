"use client";

import { useCallback, useEffect, useState } from "react";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Button, Card } from "@/components";
import { adminNavLinks, projectManagerNavLinks } from "./Overview";
import ProjectMilestonesManager from "./ProjectMilestonesManager";

type Project = { id:string; title:string; project_type:string|null; category:string; location:string; status:string; completion_percentage:number; contract_ref:string; client_id:string|null };
type Client = { id:string; name:string; client_type:string; archived_at:string|null };
type PublicEnquiry = { id:string; kind:string; name:string; email:string|null; phone:string; details:Record<string,string>; created_at:string };
const types = ["architecture_only","construction_only","design_and_build","urban_code_development"] as const;
const categories = ["Residential","Commercial","Healthcare","Estate","Renovation","Interiors"] as const;
const label = (value:string) => value.replaceAll("_"," ").replace(/\b\w/g,(letter)=>letter.toUpperCase());

const Layout = styled.div`
  display:grid;grid-template-columns:minmax(280px,420px) minmax(0,1fr);gap:20px;align-items:start;
  h2{color:var(--uc-navy);font-size:19px;margin:0 0 6px}p{color:var(--uc-grey);font-size:12px;line-height:1.55}
  label{display:block;color:var(--uc-navy);font-size:11px;font-weight:700;margin:13px 0 5px}
  input,select,textarea{width:100%;padding:11px;border:1px solid var(--uc-line);border-radius:5px;background:#fff;color:var(--uc-ink);font:inherit;font-size:12px}
  textarea{min-height:76px;resize:vertical}.row{display:flex;justify-content:space-between;gap:14px;padding:15px 0;border-bottom:1px solid var(--uc-line)}
  .row:last-child{border-bottom:0}.row strong{display:block;color:var(--uc-navy);font-size:13px}.row small{display:block;color:var(--uc-grey);font-size:11px;margin-top:4px}
  .notice{grid-column:1/-1;color:var(--uc-wine);font-size:12px}.muted{color:var(--uc-grey);font-size:11px}
  @media(max-width:900px){grid-template-columns:1fr}
`;

export default function ProjectsConnected(){
  const [projects,setProjects]=useState<Project[]>([]);
  const [clients,setClients]=useState<Client[]>([]);
  const [publicEnquiries,setPublicEnquiries]=useState<PublicEnquiry[]>([]);
  const [role,setRole]=useState("super_admin");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [projectLoadError,setProjectLoadError]=useState("");
  const [title,setTitle]=useState("");
  const [projectType,setProjectType]=useState<typeof types[number]>("design_and_build");
  const [clientId,setClientId]=useState("");
  const [showClientForm,setShowClientForm]=useState(false);
  const [clientName,setClientName]=useState("");
  const [clientType,setClientType]=useState<"individual"|"company"|"government"|"investor">("individual");
  const [clientEmail,setClientEmail]=useState("");
  const [clientPhone,setClientPhone]=useState("");
  const [category,setCategory]=useState<typeof categories[number]>("Residential");
  const [location,setLocation]=useState("");
  const [services,setServices]=useState("");
  const [year,setYear]=useState(String(new Date().getFullYear()));
  const [budget,setBudget]=useState("");
  const [plannedStart,setPlannedStart]=useState("");
  const [targetCompletion,setTargetCompletion]=useState("");
  const [timelineProjectId,setTimelineProjectId]=useState("");
  const load=useCallback(async()=>{
    setLoading(true);
    setProjectLoadError("");
    try{
      const projectsResponse=await fetch("/api/projects",{cache:"no-store"});
      const projectsResult=await projectsResponse.json();
      if(!projectsResponse.ok)throw new Error(projectsResult.error?.message||"Could not load projects.");
      setProjects(projectsResult.data||[]);
    }catch(error){setProjectLoadError(error instanceof Error?error.message:"Could not load projects.")}
    finally{setLoading(false)}
    const [clientsResult,meResult,enquiriesResult]=await Promise.allSettled([
      fetch("/api/clients",{cache:"no-store"}).then(async response=>({ok:response.ok,body:await response.json()})),
      fetch("/api/auth/me",{cache:"no-store"}).then(async response=>({ok:response.ok,body:await response.json()})),
      fetch("/api/inquiries?source=public",{cache:"no-store"}).then(async response=>({ok:response.ok,body:await response.json()})),
    ]);
    if(clientsResult.status==="fulfilled"&&clientsResult.value.ok)setClients((clientsResult.value.body.data||[]).filter((client:Client)=>!client.archived_at));
    if(meResult.status==="fulfilled"&&meResult.value.ok)setRole(meResult.value.body.data?.memberships?.[0]?.role||"project_manager");
    if(enquiriesResult.status==="fulfilled"&&enquiriesResult.value.ok)setPublicEnquiries(enquiriesResult.value.body.data||[]);
  },[]);
  useEffect(()=>{void load()},[load]);
  const createClient=async(event:React.FormEvent)=>{
    event.preventDefault();setMessage("");setBusy(true);
    try{
      const response=await fetch("/api/clients",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:clientName,clientType,email:clientEmail||null,phone:clientPhone||null,address:"",notes:""})});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not register client.");
      setClients(current=>[...current,result.data].sort((a,b)=>a.name.localeCompare(b.name)));
      setClientId(result.data.id);setClientName("");setClientEmail("");setClientPhone("");setShowClientForm(false);
      setMessage("Client registered. Complete the project details below.");
    }catch(error){setMessage(error instanceof Error?error.message:"Could not register client.")}
    finally{setBusy(false)}
  };
  const create=async(event:React.FormEvent)=>{
    event.preventDefault();setMessage("");
    if(projectType!=="urban_code_development"&&!clientId){setMessage("Select a registered client for this project.");return}
    setBusy(true);
    try{
      const response=await fetch("/api/projects",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({title,project_type:projectType,client_id:projectType==="urban_code_development"?null:clientId,category,location,year:Number(year),services_delivered:services,budget_ngn:budget||undefined,planned_start:plannedStart||null,target_completion:targetCompletion||null})});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not create project.");
      setTitle("");setLocation("");setServices("");setBudget("");setPlannedStart("");setTargetCompletion("");
      await load();setMessage(`Project created: ${result.data.contract_ref}. Assign staff from Team & Permissions.`);
    }catch(error){setMessage(error instanceof Error?error.message:"Could not create project.")}
    finally{setBusy(false)}
  };
  return <WorkspaceShell roleTitle={role==="super_admin"?"Super Admin":"Project Manager"} userName="UrbanCode" links={role==="super_admin"?adminNavLinks:projectManagerNavLinks} badgeLabel="Management" headerTitle="Company Projects" headerSubtitle="Register sites and track their verified progress.">
    <Layout>
      {message&&<div className="notice" role="status">{message}</div>}
      <Card><h2>Create a project</h2><p>Register the site first. Add team access in Team &amp; Permissions.</p>
        {projectType!=="urban_code_development"&&<>
          <Button type="button" size="sm" variant="outline" onClick={()=>setShowClientForm(value=>!value)}>{showClientForm?"Close client form":"Register a client"}</Button>
          {showClientForm&&<form onSubmit={createClient}>
            <label htmlFor="new-client-name">Client name</label><input id="new-client-name" required minLength={2} maxLength={200} value={clientName} onChange={e=>setClientName(e.target.value)}/>
            <label htmlFor="new-client-type">Client type</label><select id="new-client-type" value={clientType} onChange={e=>setClientType(e.target.value as typeof clientType)}><option value="individual">Individual</option><option value="company">Company</option><option value="government">Government</option><option value="investor">Investor</option></select>
            <label htmlFor="new-client-email">Email (optional)</label><input id="new-client-email" type="email" maxLength={320} value={clientEmail} onChange={e=>setClientEmail(e.target.value)}/>
            <label htmlFor="new-client-phone">Phone (optional)</label><input id="new-client-phone" type="tel" maxLength={40} value={clientPhone} onChange={e=>setClientPhone(e.target.value)}/>
            <Button type="submit" variant="primary" disabled={busy}>{busy?"Registering…":"Save client"}</Button>
          </form>}
        </>}
        <form onSubmit={create}>
          <label htmlFor="project-title">Project name</label><input id="project-title" required minLength={2} maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/>
          <label htmlFor="project-type">Scope</label><select id="project-type" value={projectType} onChange={e=>setProjectType(e.target.value as typeof types[number])}>{types.map(type=><option key={type} value={type}>{label(type)}</option>)}</select>
          {projectType!=="urban_code_development"&&<><label htmlFor="project-client">Client</label><select id="project-client" required value={clientId} onChange={e=>setClientId(e.target.value)}><option value="">Select a registered client</option>{clients.map(client=><option key={client.id} value={client.id}>{client.name} · {label(client.client_type)}</option>)}</select><p className="muted">Creating a project does not automatically grant portal access. Invite the client through Team &amp; Permissions when ready.</p></>}
          <label htmlFor="project-category">Category</label><select id="project-category" value={category} onChange={e=>setCategory(e.target.value as typeof categories[number])}>{categories.map(value=><option key={value}>{value}</option>)}</select>
          <label htmlFor="project-location">Location</label><input id="project-location" required minLength={2} maxLength={180} value={location} onChange={e=>setLocation(e.target.value)} placeholder="Zaria, Kaduna"/>
          <label htmlFor="project-year">Year</label><input id="project-year" required type="number" min="1900" max="2200" value={year} onChange={e=>setYear(e.target.value)}/>
          <label htmlFor="project-services">Services delivered</label><textarea id="project-services" required minLength={2} maxLength={500} value={services} onChange={e=>setServices(e.target.value)} placeholder="Architecture, construction supervision…"/>
          <label htmlFor="project-budget">Budget (NGN, optional)</label><input id="project-budget" type="number" min="0" step="0.01" value={budget} onChange={e=>setBudget(e.target.value)}/>
          <label htmlFor="project-start">Planned start (optional)</label><input id="project-start" type="date" value={plannedStart} onChange={e=>setPlannedStart(e.target.value)}/>
          <label htmlFor="project-target">Target completion (optional)</label><input id="project-target" type="date" value={targetCompletion} onChange={e=>setTargetCompletion(e.target.value)}/>
          <p className="muted">A unique contract reference is generated automatically.</p><Button type="submit" variant="primary" disabled={busy}>{busy?"Creating…":"Create project"}</Button>
        </form></Card>
      <Card><h2>Project registry</h2><p>{loading?"Loading projects…":projectLoadError?"Projects could not be loaded":`${projects.length} registered projects`}</p>
        {projectLoadError&&<p role="alert">Could not load projects: {projectLoadError} <Button type="button" variant="outline" size="sm" onClick={()=>void load()}>Retry</Button></p>}
        {!loading&&!projectLoadError&&projects.length===0&&<p>No projects registered yet.</p>}
        {projects.map(project=><div className="row" key={project.id}><div><strong>{project.title}</strong><small>{project.contract_ref} · {project.location} · {label(project.project_type||"Unclassified")}</small><small>{project.client_id ? `Client: ${clients.find(client=>client.id===project.client_id)?.name||"Registered client"} · `:""}{project.category} · {label(project.status)} · {project.completion_percentage||0}% verified progress</small></div><Button type="button" variant="outline" size="sm" onClick={()=>setTimelineProjectId(project.id)} aria-label={`Manage ${project.title} timeline`}>Timeline</Button></div>)}
      </Card>
      <Card style={{ gridColumn: "1 / -1" }}>
        <h2>Website enquiries</h2>
        <p>Latest 100 contact, quotation, and consultation requests submitted through the public website.</p>
        {!loading && publicEnquiries.length === 0 && <p>No website enquiries received yet.</p>}
        {publicEnquiries.map(item => <div className="row" key={item.id}>
          <div>
            <strong>{label(item.kind)} · {item.name}</strong>
            <small>{new Date(item.created_at).toLocaleString("en-NG")} · {item.phone} · {item.email || "No email supplied"}</small>
            {Object.entries(item.details).map(([key,value]) => <small key={key}>{label(key)}: {value}</small>)}
          </div>
        </div>)}
      </Card>
      {timelineProjectId&&<ProjectMilestonesManager key={timelineProjectId} projectId={timelineProjectId} projectTitle={projects.find(project=>project.id===timelineProjectId)?.title||"Project"} onClose={()=>setTimelineProjectId("")}/>}
    </Layout>
  </WorkspaceShell>;
}
