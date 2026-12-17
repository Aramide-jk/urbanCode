"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Button, Card } from "@/components";
import { adminNavLinks, projectManagerNavLinks } from "./Overview";

type Project = { id:string; title:string; budget_ngn:number|null };
type Entry = { id:string; project_id:string; entry_kind:"commitment"|"expense"|"payment"|"reversal"; category:string; amount_ngn:number; effective_date:string; description:string; counterparty:string|null; payment_method:string|null; payment_reference:string|null; reverses_entry_id:string|null; created_at:string };
type FinancialSummary = {project_id:string;original_budget_ngn:number|null;approved_budget_ngn:number|null;net_commitments_ngn:number;net_expenses_ngn:number;net_payments_ngn:number;unpaid_invoices_ngn:number;verified_outstanding_wages_ngn:number;expense_categories_ngn:Record<string,number>;budget_warning:"none"|"near"|"exceeded"|"unset"};
type BudgetChange = {id:string;project_id:string;previous_budget_ngn:number|null;proposed_budget_ngn:number;reason:string;status:string;decision_reason:string|null;created_at:string};
const kinds=["commitment","expense","payment"] as const;
const categories=["materials","labour","equipment","transportation","professional_fees","general_site_costs"] as const;
const label=(value:string)=>value.replaceAll("_"," ").replace(/\b\w/g,letter=>letter.toUpperCase());
const money=(value:number)=>new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:2}).format(value);
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const Layout=styled.div`
  display:grid;grid-template-columns:minmax(280px,390px) minmax(0,1fr);gap:20px;align-items:start;
  h2{color:var(--uc-navy);font-size:19px;margin:0 0 7px}p{color:var(--uc-grey);font-size:12px;line-height:1.55}
  label{display:block;color:var(--uc-navy);font-size:11px;font-weight:700;margin:13px 0 5px}
  input,select,textarea{width:100%;padding:11px;border:1px solid var(--uc-line);border-radius:5px;background:#fff;color:var(--uc-ink);font:inherit;font-size:12px}
  textarea{resize:vertical;min-height:78px}.notice{grid-column:1/-1;color:var(--uc-wine);font-size:12px}
  .summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:15px 0}.metric{border:1px solid var(--uc-line);border-radius:6px;padding:12px;background:#fff}
  .metric small{display:block;color:var(--uc-grey);font-size:10px}.metric strong{display:block;color:var(--uc-navy);font-size:17px;margin-top:5px}
  .entry{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:14px 0;border-bottom:1px solid var(--uc-line)}
  .entry:last-child{border-bottom:0}.entry strong{display:block;color:var(--uc-navy);font-size:13px}.entry small{display:block;color:var(--uc-grey);font-size:11px;margin-top:4px}
  .entry .amount{text-align:right;white-space:nowrap}.filters{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .budget-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:14px 0}
  .budget-line{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--uc-line);font-size:12px;color:var(--uc-navy)}
  .budget-line strong{white-space:nowrap}.warning{color:var(--uc-wine);font-weight:700}.budget-form{display:grid;grid-template-columns:1fr 2fr auto;gap:10px;align-items:end;margin-top:15px}.budget-form label{margin-top:0}
  @media(max-width:980px){grid-template-columns:1fr}.summary{grid-template-columns:repeat(3,minmax(0,1fr))}
  @media(max-width:570px){.summary,.budget-grid,.budget-form{grid-template-columns:1fr}.filters{grid-template-columns:1fr}}
`;

export default function FinanceConnected(){
  const [projects,setProjects]=useState<Project[]>([]);
  const [entries,setEntries]=useState<Entry[]>([]);
  const [summaries,setSummaries]=useState<FinancialSummary[]>([]);
  const [budgetChanges,setBudgetChanges]=useState<BudgetChange[]>([]);
  const [budgetPage,setBudgetPage]=useState(0);
  const [hasMoreBudgetChanges,setHasMoreBudgetChanges]=useState(false);
  const [isSuperAdmin,setIsSuperAdmin]=useState(false);
  const loadSequence=useRef(0);
  const [filterProject,setFilterProject]=useState("");
  const [fromDate,setFromDate]=useState("");
  const [toDate,setToDate]=useState("");
  const [projectId,setProjectId]=useState("");
  const [entryKind,setEntryKind]=useState<typeof kinds[number]>("expense");
  const [category,setCategory]=useState<typeof categories[number]>("materials");
  const [amount,setAmount]=useState("");
  const [effectiveDate,setEffectiveDate]=useState(today);
  const [description,setDescription]=useState("");
  const [counterparty,setCounterparty]=useState("");
  const [paymentMethod,setPaymentMethod]=useState("");
  const [paymentReference,setPaymentReference]=useState("");
  const [requestKey,setRequestKey]=useState(()=>crypto.randomUUID());
  const [budgetAmount,setBudgetAmount]=useState("");
  const [budgetReason,setBudgetReason]=useState("");
  const [budgetRequestKey,setBudgetRequestKey]=useState(()=>crypto.randomUUID());
  const [message,setMessage]=useState("");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const load=useCallback(async(budgetProjectId?:string)=>{
    const sequence=++loadSequence.current;
    setLoading(true);
    try{
      const [projectsResponse,meResponse,allBudgetsResponse]=await Promise.all([fetch("/api/projects",{cache:"no-store"}),fetch("/api/auth/me",{cache:"no-store"}),fetch("/api/budgets",{cache:"no-store"})]);
      const projectsResult=await projectsResponse.json();
      const meResult=await meResponse.json();
      const allBudgetsResult=await allBudgetsResponse.json();
      if(!projectsResponse.ok)throw new Error(projectsResult.error?.message||"Could not load projects.");
      if(!meResponse.ok)throw new Error(meResult.error?.message||"Could not load your role.");
      if(!allBudgetsResponse.ok)throw new Error(allBudgetsResult.error?.message||"Could not load authorized projects.");
      const allowedIds=new Set<string>((allBudgetsResult.data?.summaries||[]).map((item:FinancialSummary)=>item.project_id));
      const allowedProjects=(projectsResult.data||[]).filter((project:Project)=>allowedIds.has(project.id));
      const selectedId=budgetProjectId&&allowedIds.has(budgetProjectId)?budgetProjectId:allowedProjects[0]?.id||"";
      const budgetResponse=await fetch(`/api/budgets${selectedId?`?projectId=${encodeURIComponent(selectedId)}`:""}`,{cache:"no-store"});
      const budgetResult=await budgetResponse.json();
      if(!budgetResponse.ok)throw new Error(budgetResult.error?.message||"Could not load budget summaries.");
      const allEntries:Entry[]=[];
      for(let page=0;;page++){
        const financeResponse=await fetch(`/api/finance?page=${page}`,{cache:"no-store"});
        const financeResult=await financeResponse.json();
        if(!financeResponse.ok)throw new Error(financeResult.error?.message||"Could not load finance records.");
        const batch=(financeResult.data||[]) as Entry[];
        allEntries.push(...batch);
        if(batch.length<200)break;
      }
      if(sequence!==loadSequence.current)return;
      setProjects(allowedProjects);setEntries(allEntries);
      setSummaries(budgetResult.data?.summaries||[]);setBudgetChanges(budgetResult.data?.changes||[]);
      setBudgetPage(0);setHasMoreBudgetChanges(Boolean(budgetResult.data?.hasMoreChanges));
      setIsSuperAdmin(meResult.data?.memberships?.[0]?.role==="super_admin");
      setProjectId(selectedId);
    }catch(error){if(sequence===loadSequence.current)setMessage(error instanceof Error?error.message:"Could not load finance records.");throw error}
    finally{if(sequence===loadSequence.current)setLoading(false)}
  },[]);
  useEffect(()=>{void load().catch(()=>undefined)},[load]);
  const visible=useMemo(()=>entries.filter(entry=>(!filterProject||entry.project_id===filterProject)&&(!fromDate||entry.effective_date>=fromDate)&&(!toDate||entry.effective_date<=toDate)),[entries,filterProject,fromDate,toDate]);
  const sums=useMemo(()=>{
    const byId=new Map(entries.map(entry=>[entry.id,entry]));
    const total=(kind:Entry["entry_kind"])=>visible.reduce((sum,entry)=>{
      if(entry.entry_kind===kind)return sum+Number(entry.amount_ngn);
      if(entry.entry_kind==="reversal"&&byId.get(entry.reverses_entry_id||"")?.entry_kind===kind)return sum-Number(entry.amount_ngn);
      return sum;
    },0);
    return {commitment:total("commitment"),expense:total("expense"),payment:total("payment")};
  },[visible,entries]);
  const post=async(payload:Record<string,unknown>)=>{
    const response=await fetch("/api/finance",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not save finance entry.");return result.data as Entry;
  };
  const create=async(event:React.FormEvent)=>{
    event.preventDefault();setMessage("");setBusy(true);
    try{
      await post({projectId,entryKind,category,amountNgn:Number(amount),effectiveDate,description,counterparty:counterparty||null,paymentMethod:entryKind==="payment"?paymentMethod:null,paymentReference:entryKind==="payment"?paymentReference:null,idempotencyKey:requestKey});
      setRequestKey(crypto.randomUUID());setAmount("");setDescription("");setCounterparty("");setPaymentMethod("");setPaymentReference("");
      await load(filterProject||projectId);setMessage("Finance entry recorded. It remains in the audit history.");
    }catch(error){setMessage(error instanceof Error?error.message:"Could not save finance entry.")}
    finally{setBusy(false)}
  };
  const reverse=async(entry:Entry)=>{
    if(!window.confirm(`Reverse ${money(Number(entry.amount_ngn))} for ${entry.description}? This creates a permanent correction entry.`))return;
    setBusy(true);setMessage("");
    try{
      await post({projectId:entry.project_id,entryKind:"reversal",category:entry.category,amountNgn:Number(entry.amount_ngn),effectiveDate:today(),description:`Correction: ${entry.description}`,reversesEntryId:entry.id,idempotencyKey:crypto.randomUUID()});
      await load(filterProject||projectId);setMessage("Correction recorded with a linked reversal.");
    }catch(error){setMessage(error instanceof Error?error.message:"Could not reverse entry.")}
    finally{setBusy(false)}
  };
  const reversed=new Set(entries.filter(entry=>entry.entry_kind==="reversal").map(entry=>entry.reverses_entry_id));
  const selectedSummary=summaries.find(item=>item.project_id===(filterProject||projectId));
  const selectedChanges=budgetChanges.filter(change=>change.project_id===(filterProject||projectId));
  const loadOlderBudgetChanges=async()=>{
    const selectedId=filterProject||projectId;
    if(!selectedId||!hasMoreBudgetChanges)return;
    const sequence=loadSequence.current;
    setBusy(true);setMessage("");
    try{
      const nextPage=budgetPage+1;
      const response=await fetch(`/api/budgets?projectId=${encodeURIComponent(selectedId)}&page=${nextPage}`,{cache:"no-store"});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not load older budget changes.");
      if(sequence!==loadSequence.current)return;
      setBudgetChanges(current=>[...current,...(result.data?.changes||[]).filter((row:BudgetChange)=>!current.some(item=>item.id===row.id))]);
      setBudgetPage(nextPage);setHasMoreBudgetChanges(Boolean(result.data?.hasMoreChanges));
    }catch(error){if(sequence===loadSequence.current)setMessage(error instanceof Error?error.message:"Could not load older budget changes.")}
    finally{setBusy(false)}
  };
  const requestBudget=async(event:React.FormEvent)=>{
    event.preventDefault();setBusy(true);setMessage("");
    try{
      const response=await fetch("/api/budgets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"propose",projectId:filterProject||projectId,proposedBudgetNgn:Number(budgetAmount),reason:budgetReason,idempotencyKey:budgetRequestKey})});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not propose budget change.");
      setBudgetRequestKey(crypto.randomUUID());setBudgetAmount("");setBudgetReason("");await load(filterProject||projectId);setMessage("Budget change submitted for Super Admin approval.");
    }catch(error){setMessage(error instanceof Error?error.message:"Could not propose budget change.")}
    finally{setBusy(false)}
  };
  const decideBudget=async(change:BudgetChange,decision:"approve"|"reject")=>{
    const reason=window.prompt(`${decision==="approve"?"Approval":"Rejection"} reason for this budget change:`);
    if(!reason?.trim())return;
    setBusy(true);setMessage("");
    try{
      const response=await fetch("/api/budgets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"decide",changeId:change.id,decision,reason:reason.trim(),idempotencyKey:crypto.randomUUID()})});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not decide budget change.");
      await load(filterProject||projectId);setMessage(`Budget change ${decision==="approve"?"approved":"rejected"}.`);
    }catch(error){setMessage(error instanceof Error?error.message:"Could not decide budget change.")}
    finally{setBusy(false)}
  };
  return <WorkspaceShell roleTitle={isSuperAdmin?"Super Admin":"Project Manager"} userName="UrbanCode" links={isSuperAdmin?adminNavLinks:projectManagerNavLinks} badgeLabel="Management" headerTitle="Project Finance" headerSubtitle="Track commitments, incurred costs and payments in NGN.">
    <Layout>
      {message&&<div className="notice" role="status">{message}</div>}
      <Card style={{gridColumn:"1 / -1"}}><h2>Approved budget and obligations</h2><p>Choose a project below to review its full financial position. Commitments, costs and payments represent different stages of spending.</p>
        <div className="filters"><div><label htmlFor="budget-project">Project</label><select id="budget-project" value={filterProject||projectId} onChange={event=>{setFilterProject(event.target.value);setProjectId(event.target.value);void load(event.target.value).catch(()=>undefined)}}><option value="">Select project</option>{projects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}</select></div></div>
        {selectedSummary?<><div className="budget-grid">
          <div className="metric"><small>Original budget</small><strong>{selectedSummary.original_budget_ngn==null?"Not set":money(Number(selectedSummary.original_budget_ngn))}</strong></div>
          <div className="metric"><small>Current approved budget</small><strong>{selectedSummary.approved_budget_ngn==null?"Not set":money(Number(selectedSummary.approved_budget_ngn))}</strong></div>
          <div className="metric"><small>Budget position</small><strong className={selectedSummary.budget_warning==="near"||selectedSummary.budget_warning==="exceeded"?"warning":""}>{selectedSummary.budget_warning==="unset"?"No budget set":selectedSummary.budget_warning==="near"?"Near limit":selectedSummary.budget_warning==="exceeded"?"Limit reached":"Within budget"}</strong></div>
        </div><div className="budget-grid">
          <div className="metric"><small>Committed to suppliers</small><strong>{money(Number(selectedSummary.net_commitments_ngn))}</strong></div>
          <div className="metric"><small>Expenses incurred</small><strong>{money(Number(selectedSummary.net_expenses_ngn))}</strong></div>
          <div className="metric"><small>Payments made</small><strong>{money(Number(selectedSummary.net_payments_ngn))}</strong></div>
          <div className="metric"><small>Unpaid approved invoices</small><strong>{money(Number(selectedSummary.unpaid_invoices_ngn))}</strong></div>
          <div className="metric"><small>Verified wages outstanding</small><strong>{money(Number(selectedSummary.verified_outstanding_wages_ngn))}</strong></div>
        </div><h2>Expense categories</h2>{Object.entries(selectedSummary.expense_categories_ngn||{}).map(([name,value])=><div className="budget-line" key={name}><span>{label(name)}</span><strong>{money(Number(value))}</strong></div>)}</>:<p>{loading?"Loading budget…":"Select a project to see its approved budget."}</p>}
        <form className="budget-form" onSubmit={requestBudget}><div><label htmlFor="proposed-budget">Proposed budget (NGN)</label><input id="proposed-budget" type="number" min="0" max="99999999999999.99" step="0.01" required value={budgetAmount} onChange={event=>setBudgetAmount(event.target.value)}/></div><div><label htmlFor="budget-reason">Reason for change</label><input id="budget-reason" minLength={10} maxLength={1000} required value={budgetReason} onChange={event=>setBudgetReason(event.target.value)}/></div><Button type="submit" variant="primary" disabled={busy||!(filterProject||projectId)}>{busy?"Saving…":"Propose change"}</Button></form>
        {selectedChanges.length>0&&<><h2 style={{marginTop:22}}>Budget change history</h2>{selectedChanges.map(change=><div className="entry" key={change.id}><div><strong>{money(Number(change.proposed_budget_ngn))} · {label(change.status)}</strong><small>{change.reason} · {new Date(change.created_at).toLocaleDateString("en-NG")}</small>{change.decision_reason&&<small>Decision: {change.decision_reason}</small>}</div>{change.status==="pending"&&isSuperAdmin&&<div className="amount"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void decideBudget(change,"approve")}>Approve</Button> <Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void decideBudget(change,"reject")}>Reject</Button></div>}</div>)}{hasMoreBudgetChanges&&<Button type="button" variant="outline" disabled={busy} onClick={()=>void loadOlderBudgetChanges()}>Load older changes</Button>}</>}
      </Card>
      <Card><h2>Record a finance entry</h2><p>Each type is tracked separately. Record a payment only when money has actually moved.</p>
        <form onSubmit={create}>
          <label htmlFor="finance-project">Project</label><select id="finance-project" required value={projectId} onChange={event=>setProjectId(event.target.value)}><option value="">Select project</option>{projects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}</select>
          <label htmlFor="finance-kind">Entry type</label><select id="finance-kind" value={entryKind} onChange={event=>setEntryKind(event.target.value as typeof entryKind)}>{kinds.map(kind=><option key={kind} value={kind}>{label(kind)}</option>)}</select>
          <label htmlFor="finance-category">Category</label><select id="finance-category" value={category} onChange={event=>setCategory(event.target.value as typeof category)}>{categories.map(value=><option key={value} value={value}>{label(value)}</option>)}</select>
          <label htmlFor="finance-amount">Amount (NGN)</label><input id="finance-amount" type="number" min="0.01" max="99999999999999.99" step="0.01" required value={amount} onChange={event=>setAmount(event.target.value)}/>
          <label htmlFor="finance-date">Effective date</label><input id="finance-date" type="date" required value={effectiveDate} onChange={event=>setEffectiveDate(event.target.value)}/>
          <label htmlFor="finance-description">Description</label><textarea id="finance-description" minLength={3} maxLength={1000} required value={description} onChange={event=>setDescription(event.target.value)}/>
          <label htmlFor="finance-counterparty">Supplier or payee (optional)</label><input id="finance-counterparty" maxLength={200} value={counterparty} onChange={event=>setCounterparty(event.target.value)}/>
          {entryKind==="payment"&&<><label htmlFor="finance-method">Payment method</label><input id="finance-method" maxLength={80} required value={paymentMethod} onChange={event=>setPaymentMethod(event.target.value)}/><label htmlFor="finance-reference">Payment reference (optional)</label><input id="finance-reference" maxLength={120} value={paymentReference} onChange={event=>setPaymentReference(event.target.value)}/></>}
          <Button type="submit" variant="primary" disabled={busy||!projects.length}>{busy?"Saving…":"Record entry"}</Button>
        </form></Card>
      <Card><h2>Finance ledger</h2><p>{loading?"Loading entries…":"Filter by project and date. Reversals remain visible for audit."}</p>
        <div className="filters"><div><label htmlFor="filter-project">Project</label><select id="filter-project" value={filterProject} onChange={event=>{setFilterProject(event.target.value);void load(event.target.value||projectId).catch(()=>undefined)}}><option value="">All projects</option>{projects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}</select></div><div><label htmlFor="finance-from">From</label><input id="finance-from" type="date" value={fromDate} onChange={event=>setFromDate(event.target.value)}/></div><div><label htmlFor="finance-to">To</label><input id="finance-to" type="date" value={toDate} onChange={event=>setToDate(event.target.value)}/></div></div>
        <div className="summary"><div className="metric"><small>Commitments</small><strong>{money(sums.commitment)}</strong></div><div className="metric"><small>Expenses incurred</small><strong>{money(sums.expense)}</strong></div><div className="metric"><small>Payments made</small><strong>{money(sums.payment)}</strong></div></div>
        {!loading&&visible.length===0&&<p>No finance entries match these filters.</p>}
        {visible.map(entry=><div className="entry" key={entry.id}><div><strong>{label(entry.entry_kind)} · {label(entry.category)}</strong><small>{projects.find(project=>project.id===entry.project_id)?.title||"Project"} · {entry.effective_date}</small><small>{entry.description}{entry.counterparty?` · ${entry.counterparty}`:""}</small>{entry.entry_kind==="reversal"&&<small>Reverses {entry.reverses_entry_id?.slice(0,8)}</small>}</div><div className="amount"><strong>{money(Number(entry.amount_ngn))}</strong>{entry.entry_kind!=="reversal"&&!reversed.has(entry.id)&&<Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void reverse(entry)}>Reverse</Button>}</div></div>)}
      </Card>
    </Layout>
  </WorkspaceShell>;
}
