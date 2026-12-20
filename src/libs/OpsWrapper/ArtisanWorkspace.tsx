"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Button, Card } from "@/components";
import { adminNavLinks, projectManagerNavLinks } from "@/libs/AdminWrapper/Overview";
import { cacheAssignedProjects, getCachedProjects } from "@/lib/offline";
import { cacheArtisans, getCachedArtisans, listArtisanWork, saveArtisanWork, syncArtisanWork, type PendingArtisanWork } from "@/lib/offline-artisans";
import { createClient } from "@/lib/supabase/client";

type Project={id:string;title:string;location?:string;status?:string};
type Artisan={id:string;full_name:string;trade:string;pay_basis:string;rate_ngn:number;rate_unit:string;active:boolean};
type Work={id:string;artisan_id:string;work_date:string;description:string;units:number;earned_ngn:number;status:string};
type Cash={id:string;artisan_id:string;cash_kind:string;amount_ngn:number;paid_on:string;reverses_entry_id:string|null};
type Balance={artisan_id:string;earned_ngn:number;paid_ngn:number;advance_ngn:number;outstanding_ngn:number;credit_ngn:number};
type Data={artisans:Artisan[];work:Work[];cash?:Cash[];balances?:Balance[]};
const money=(value:number)=>new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:2}).format(value);
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const Layout=styled.div`
  display:grid;grid-template-columns:minmax(280px,390px) minmax(0,1fr);gap:20px;align-items:start;
  h2{color:var(--uc-navy);font-size:19px;margin:0 0 7px}h3{color:var(--uc-navy);font-size:15px;margin:20px 0 6px}p{color:var(--uc-grey);font-size:12px;line-height:1.55}
  label{display:block;color:var(--uc-navy);font-size:11px;font-weight:700;margin:13px 0 5px}
  input,select,textarea{width:100%;padding:11px;border:1px solid var(--uc-line);border-radius:5px;background:#fff;color:var(--uc-ink);font:inherit;font-size:12px}
  textarea{min-height:70px;resize:vertical}.notice{grid-column:1/-1;color:var(--uc-wine);font-size:12px}
  .row{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:13px 0;border-bottom:1px solid var(--uc-line)}.row:last-child{border-bottom:0}
  .row strong{display:block;color:var(--uc-navy);font-size:13px}.row small{display:block;color:var(--uc-grey);font-size:11px;margin-top:3px}.amount{text-align:right;white-space:nowrap}
  .balance{display:grid;grid-template-columns:repeat(auto-fit,minmax(95px,1fr));gap:8px;margin-top:12px}.balance div{padding:9px;border:1px solid var(--uc-line);border-radius:5px}.balance small{display:block;color:var(--uc-grey);font-size:10px}.balance strong{display:block;color:var(--uc-navy);font-size:12px;margin-top:3px}
  @media(max-width:980px){grid-template-columns:1fr}.balance{grid-template-columns:repeat(2,minmax(0,1fr))}
`;

export default function ArtisanWorkspace(){
  const [role,setRole]=useState("");
  const [userId,setUserId]=useState("");
  const [offlineRows,setOfflineRows]=useState<PendingArtisanWork[]>([]);
  const manager=role==="super_admin"||role==="project_manager";
  const [projects,setProjects]=useState<Project[]>([]);
  const [projectId,setProjectId]=useState("");
  const [data,setData]=useState<Data>({artisans:[],work:[]});
  const [message,setMessage]=useState("");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [name,setName]=useState("");const [trade,setTrade]=useState("");
  const [basis,setBasis]=useState<"daily"|"weekly"|"completed_work">("daily");
  const [rate,setRate]=useState("");const [rateUnit,setRateUnit]=useState("day");
  const [artisanId,setArtisanId]=useState("");const [workDate,setWorkDate]=useState(today);
  const [description,setDescription]=useState("");const [units,setUnits]=useState("1");
  const [workKey,setWorkKey]=useState(()=>crypto.randomUUID());
  const [cashArtisanId,setCashArtisanId]=useState("");const [cashKind,setCashKind]=useState<"payment"|"advance">("payment");
  const [amount,setAmount]=useState("");const [paidOn,setPaidOn]=useState(today);
  const [method,setMethod]=useState("");const [reference,setReference]=useState("");
  const [cashKey,setCashKey]=useState(()=>crypto.randomUUID());
  const loadData=useCallback(async(id:string)=>{
    if(!id){setData({artisans:[],work:[]});setLoading(false);return}
    setLoading(true);
    try{
      if(!navigator.onLine)throw new Error("offline");
      const response=await fetch(`/api/artisans?projectId=${encodeURIComponent(id)}`,{cache:"no-store"});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not load artisans.");
      setData(result.data);setArtisanId(current=>current||result.data.artisans?.[0]?.id||"");
      setCashArtisanId(current=>current||result.data.artisans?.[0]?.id||"");
      if(userId)await cacheArtisans(userId,id,result.data.artisans||[]);
    }catch(error){
      if(userId&&!navigator.onLine){
        const artisans=await getCachedArtisans(userId,id).catch(()=>[]);
        setData({artisans,work:[]});setArtisanId(current=>current||artisans[0]?.id||"");
        setMessage("Working offline. Artisan details are from the last synchronization. Pending work stays on this device.");
      }else setMessage(error instanceof Error?error.message:"Could not load artisans.");
    }
    finally{setLoading(false)}
  },[userId]);
  useEffect(()=>{
    let active=true;
    (async()=>{
      try{
        const [meResponse,projectsResponse]=await Promise.all([fetch("/api/auth/me",{cache:"no-store"}),fetch("/api/projects",{cache:"no-store"})]);
        const [me,projectResult]=await Promise.all([meResponse.json(),projectsResponse.json()]);
        if(!meResponse.ok||!projectsResponse.ok)throw new Error(me.error?.message||projectResult.error?.message||"Could not open artisan workspace.");
        if(!active)return;
        const id=me.data.id as string;
        setUserId(id);setRole(me.data.memberships?.[0]?.role||"");setProjects(projectResult.data||[]);setProjectId(projectResult.data?.[0]?.id||"");
        localStorage.setItem("urbancode_offline_user_id",id);localStorage.setItem("urbancode_offline_role",me.data.memberships?.[0]?.role||"");
        await cacheAssignedProjects(id,(projectResult.data||[]).map((project:Project)=>({id:project.id,title:project.title,location:project.location||"",status:project.status||""})));
      }catch(error){
        if(!active)return;
        const id=localStorage.getItem("urbancode_offline_user_id");
        if(!navigator.onLine&&id){
          const session=await createClient().auth.getSession().catch(()=>null);
          if(session?.data.session?.user.id===id&&(session?.data.session?.expires_at||0)*1000>Date.now()){
            const cached=await getCachedProjects(id).catch(()=>[]);
            if(!active)return;
            setUserId(id);setRole(localStorage.getItem("urbancode_offline_role")||"site_engineer");
            setProjects(cached.map(project=>({id:project.id,title:project.title})));setProjectId(cached[0]?.id||"");
            setMessage("Working offline. Pending artisan work will synchronize when connectivity returns.");return;
          }
        }
        setMessage(error instanceof Error?error.message:"Could not open artisan workspace.");setLoading(false);
      }
    })();return()=>{active=false};
  },[]);
  useEffect(()=>{void loadData(projectId)},[projectId,loadData]);
  useEffect(()=>{if(process.env.NODE_ENV === "production" && "serviceWorker" in navigator)void navigator.serviceWorker.register("/urbancode-sw.js").catch(()=>{})},[]);
  const refreshQueue=useCallback(async()=>{if(userId)setOfflineRows(await listArtisanWork(userId,projectId).catch(()=>[]))},[userId,projectId]);
  useEffect(()=>{void refreshQueue()},[refreshQueue]);
  useEffect(()=>{
    if(!userId)return;
    const run=()=>{if(navigator.onLine)void syncArtisanWork(userId).then(async result=>{
      await refreshQueue();if(result.synced)await loadData(projectId);
      if(result.conflicts)setMessage("Some artisan work needs review before it can synchronize.");
    }).catch(()=>{})};
    run();window.addEventListener("online",run);
    const onVisibility=()=>{if(document.visibilityState==="visible")run()};
    document.addEventListener("visibilitychange",onVisibility);
    const timer=window.setInterval(run,60000);
    return()=>{window.removeEventListener("online",run);document.removeEventListener("visibilitychange",onVisibility);window.clearInterval(timer)};
  },[userId,projectId,refreshQueue,loadData]);
  const post=async(payload:Record<string,unknown>)=>{
    const response=await fetch("/api/artisans",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not save artisan record.");return result.data;
  };
  const add=async(event:React.FormEvent)=>{
    event.preventDefault();setBusy(true);setMessage("");
    try{const created=await post({action:"add",projectId,fullName:name,trade,payBasis:basis,rateNgn:Number(rate),rateUnit});
      setName("");setTrade("");setRate("");setArtisanId(created.id);setCashArtisanId(created.id);await loadData(projectId);setMessage("Artisan added to this project.");
    }catch(error){setMessage(error instanceof Error?error.message:"Could not add artisan.")}finally{setBusy(false)}
  };
  const recordWork=async(event:React.FormEvent)=>{
    event.preventDefault();setBusy(true);setMessage("");
    try{
      if(!userId)throw new Error("Sign in online before recording artisan work on this device.");
      await saveArtisanWork({localId:crypto.randomUUID(),userId,projectId,artisanId,workDate,description:description.trim(),units:Number(units),idempotencyKey:workKey,status:"pending_sync",retryCount:0,nextRetryAt:0,lastError:null,serverId:null,createdAt:new Date().toISOString()});
      setWorkKey(crypto.randomUUID());setDescription("");setUnits("1");await refreshQueue();
      setMessage(navigator.onLine?"Saved on this device. Synchronizing work now…":"Saved on this device. Work is pending synchronization. Do not clear browser data.");
      if(navigator.onLine){const result=await syncArtisanWork(userId);await refreshQueue();if(result.synced)await loadData(projectId);if(result.conflicts)setMessage("Work needs attention before synchronization.");else if(result.failed)setMessage("Work remains saved on this device and will retry automatically.");else setMessage("Work synchronized. Earnings count after manager verification.")}
    }catch(error){setMessage(error instanceof Error?error.message:"Could not record work.")}finally{setBusy(false)}
  };
  const verify=async(id:string)=>{
    setBusy(true);setMessage("");
    try{await post({action:"verify",workEntryId:id});await loadData(projectId);setMessage("Work verified and added to earned wages.")}
    catch(error){setMessage(error instanceof Error?error.message:"Could not verify work.")}finally{setBusy(false)}
  };
  const recordCash=async(event:React.FormEvent)=>{
    event.preventDefault();setBusy(true);setMessage("");
    try{await post({action:"cash",artisanId:cashArtisanId,cashKind,amountNgn:Number(amount),paidOn,method,reference:reference||null,idempotencyKey:cashKey});
      setCashKey(crypto.randomUUID());setAmount("");setReference("");await loadData(projectId);setMessage("Cash movement recorded. Partial balances are updated.");
    }catch(error){setMessage(error instanceof Error?error.message:"Could not record payment.")}finally{setBusy(false)}
  };
  const reversed=new Set((data.cash||[]).filter(entry=>entry.cash_kind==="reversal").map(entry=>entry.reverses_entry_id));
  const reverse=async(entry:Cash)=>{
    if(!window.confirm(`Reverse ${money(Number(entry.amount_ngn))}? This creates a permanent correction.`))return;
    setBusy(true);setMessage("");
    try{await post({action:"cash",artisanId:entry.artisan_id,cashKind:"reversal",amountNgn:Number(entry.amount_ngn),paidOn:today(),method:"Correction",reversesEntryId:entry.id,idempotencyKey:crypto.randomUUID()});
      await loadData(projectId);setMessage("Payment correction recorded.");
    }catch(error){setMessage(error instanceof Error?error.message:"Could not reverse payment.")}finally{setBusy(false)}
  };
  const selected=data.artisans.find(artisan=>artisan.id===artisanId);
  const links=role==="super_admin"?adminNavLinks:role==="project_manager"?projectManagerNavLinks:[{label:"Site Daily Diary",href:"/ops/site-diary"},{label:"Artisan Work",href:"/ops/artisans"},{label:"Material Inventory",href:"/ops/inventory"}];
  return <WorkspaceShell roleTitle={manager?"Project Leadership":"Site Team"} userName="UrbanCode" links={links} badgeLabel="Site Operations" headerTitle="Artisan Work & Wages" headerSubtitle="Record individual work, verify earnings and track payments." actions={<select aria-label="Project" value={projectId} onChange={event=>{setProjectId(event.target.value);setArtisanId("");setCashArtisanId("")}} style={{padding:9,border:"1px solid #e3ded6",borderRadius:7,background:"#fff"}}>{projects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}</select>}>
    <Layout>
      {message&&<div className="notice" role="status">{message}</div>}
      {offlineRows.some(row=>row.status!=="synced")&&<div className="notice" role="status">{offlineRows.filter(row=>row.status!=="synced").length} artisan work record(s) remain on this device. Do not clear browser data until they synchronize.</div>}
      {!loading&&!projects.length&&<div className="notice" role="status">No project is assigned to this account yet.</div>}
      <div>
        {manager&&<Card><h2>Add an artisan</h2><p>No login account is required. Set the agreed rate and unit.</p><form onSubmit={add}>
          <label htmlFor="artisan-name">Name</label><input id="artisan-name" required minLength={2} maxLength={160} value={name} onChange={event=>setName(event.target.value)}/>
          <label htmlFor="artisan-trade">Trade</label><input id="artisan-trade" required minLength={2} maxLength={100} value={trade} onChange={event=>setTrade(event.target.value)} placeholder="Plumber"/>
          <label htmlFor="artisan-basis">Pay basis</label><select id="artisan-basis" value={basis} onChange={event=>{const value=event.target.value as typeof basis;setBasis(value);setRateUnit(value==="daily"?"day":value==="weekly"?"week":"unit")}}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="completed_work">Completed work</option></select>
          <label htmlFor="artisan-rate">Agreed rate (NGN)</label><input id="artisan-rate" type="number" min="0.01" step="0.01" required value={rate} onChange={event=>setRate(event.target.value)}/>
          <label htmlFor="artisan-unit">Rate unit</label><input id="artisan-unit" required minLength={2} maxLength={40} value={rateUnit} onChange={event=>setRateUnit(event.target.value)}/>
          <Button type="submit" variant="primary" disabled={busy||!projectId}>{busy?"Saving…":"Add artisan"}</Button>
        </form></Card>}
        <Card><h2>Record work</h2><p>Enter units matching the agreed rate: days, weeks or completed work units.</p><form onSubmit={recordWork}>
          <label htmlFor="work-artisan">Artisan</label><select id="work-artisan" required value={artisanId} onChange={event=>setArtisanId(event.target.value)}><option value="">Select artisan</option>{data.artisans.filter(item=>item.active).map(item=><option key={item.id} value={item.id}>{item.full_name} · {item.trade}</option>)}</select>
          {selected&&<p>{money(Number(selected.rate_ngn))} per {selected.rate_unit}</p>}
          <label htmlFor="work-date">Date</label><input id="work-date" type="date" required value={workDate} onChange={event=>setWorkDate(event.target.value)}/>
          <label htmlFor="work-units">Units worked</label><input id="work-units" type="number" min="0.001" max="1000000" step="0.001" required value={units} onChange={event=>setUnits(event.target.value)}/>
          <label htmlFor="work-description">Work completed</label><textarea id="work-description" required minLength={3} maxLength={1000} value={description} onChange={event=>setDescription(event.target.value)}/>
          <Button type="submit" variant="primary" disabled={busy||!artisanId}>{busy?"Saving…":"Record work"}</Button>
        </form></Card>
        {manager&&<Card><h2>Record cash movement</h2><p>Payments cannot exceed verified wages due. Use an advance for money paid early.</p><form onSubmit={recordCash}>
          <label htmlFor="cash-artisan">Artisan</label><select id="cash-artisan" required value={cashArtisanId} onChange={event=>setCashArtisanId(event.target.value)}><option value="">Select artisan</option>{data.artisans.map(item=><option key={item.id} value={item.id}>{item.full_name}</option>)}</select>
          <label htmlFor="cash-kind">Type</label><select id="cash-kind" value={cashKind} onChange={event=>setCashKind(event.target.value as typeof cashKind)}><option value="payment">Payment against earned wages</option><option value="advance">Advance</option></select>
          <label htmlFor="cash-amount">Amount (NGN)</label><input id="cash-amount" type="number" min="0.01" step="0.01" required value={amount} onChange={event=>setAmount(event.target.value)}/>
          <label htmlFor="cash-date">Paid on</label><input id="cash-date" type="date" required value={paidOn} onChange={event=>setPaidOn(event.target.value)}/>
          <label htmlFor="cash-method">Method</label><input id="cash-method" required minLength={2} maxLength={80} value={method} onChange={event=>setMethod(event.target.value)} placeholder="Bank transfer"/>
          <label htmlFor="cash-reference">Reference (optional)</label><input id="cash-reference" maxLength={120} value={reference} onChange={event=>setReference(event.target.value)}/>
          <Button type="submit" variant="primary" disabled={busy||!cashArtisanId}>{busy?"Saving…":"Record cash movement"}</Button>
        </form></Card>}
      </div>
      <div><Card><h2>Pending on this device</h2>{offlineRows.filter(row=>row.status!=="synced").map(row=><div className="row" key={row.localId}><div><strong>{data.artisans.find(artisan=>artisan.id===row.artisanId)?.full_name||"Artisan"} · {row.status.replaceAll("_"," ")}</strong><small>{row.workDate} · {row.description}</small>{row.lastError&&<small>{row.lastError}</small>}</div></div>)}{!offlineRows.some(row=>row.status!=="synced")&&<p>No unsynchronized artisan work.</p>}{offlineRows.some(row=>row.status!=="synced")&&<Button type="button" variant="outline" size="sm" disabled={!navigator.onLine||busy} onClick={()=>void syncArtisanWork(userId).then(refreshQueue)}>Retry synchronization</Button>}</Card><Card><h2>Artisan register</h2><p>{loading?"Loading…":`${data.artisans.length} artisans on this project`}</p>
        {data.artisans.map(artisan=>{const balance=data.balances?.find(item=>item.artisan_id===artisan.id);return <div className="row" key={artisan.id}><div style={{width:"100%"}}><strong>{artisan.full_name} · {artisan.trade}</strong><small>{money(Number(artisan.rate_ngn))} per {artisan.rate_unit}</small>{balance&&<div className="balance"><div><small>Earned</small><strong>{money(Number(balance.earned_ngn))}</strong></div><div><small>Paid</small><strong>{money(Number(balance.paid_ngn))}</strong></div><div><small>Advances</small><strong>{money(Number(balance.advance_ngn))}</strong></div><div><small>Outstanding</small><strong>{money(Number(balance.outstanding_ngn))}</strong></div><div><small>Credit</small><strong>{money(Number(balance.credit_ngn))}</strong></div></div>}</div></div>})}
        {!loading&&!data.artisans.length&&<p>No artisans have been added to this project.</p>}
      </Card><Card><h2>Work awaiting verification</h2>{data.work.filter(item=>item.status==="pending").map(item=><div className="row" key={item.id}><div><strong>{data.artisans.find(artisan=>artisan.id===item.artisan_id)?.full_name||"Artisan"}</strong><small>{item.work_date} · {item.description} · {item.units} units · {money(Number(item.earned_ngn))}</small></div>{manager&&<Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void verify(item.id)}>Verify</Button>}</div>)}{!data.work.some(item=>item.status==="pending")&&<p>No work awaiting verification.</p>}</Card>
        {manager&&<Card><h2>Cash history</h2>{(data.cash||[]).map(item=><div className="row" key={item.id}><div><strong>{data.artisans.find(artisan=>artisan.id===item.artisan_id)?.full_name||"Artisan"} · {item.cash_kind}</strong><small>{item.paid_on}</small></div><div className="amount"><strong>{money(Number(item.amount_ngn))}</strong>{item.cash_kind!=="reversal"&&!reversed.has(item.id)&&<Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void reverse(item)}>Reverse</Button>}</div></div>)}{!data.cash?.length&&<p>No payments or advances recorded.</p>}</Card>}
      </div>
    </Layout>
  </WorkspaceShell>;
}
