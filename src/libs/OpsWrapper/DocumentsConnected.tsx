"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { adminNavLinks, projectManagerNavLinks } from "@/libs/AdminWrapper/Overview";
import { Button, Card } from "@/components";

type Project={id:string;title:string};
type Revision={id:string;revision_number:number;revision_note:string;file_name:string;content_type:string;file_size:number;status:string;client_visible:boolean;uploaded_at:string|null;uploaded_by:string;document_approval_events:Array<{id:string;decision:string;decision_source:string;comments:string;decided_at:string}>};
type Document={id:string;title:string;document_type:string;document_revisions:Revision[]};
const types=["architectural","structural","technical_specification","other"] as const;
const label=(value:string)=>value.replaceAll("_"," ").replace(/\b\w/g,letter=>letter.toUpperCase());
const Layout=styled.div`
  display:grid;grid-template-columns:minmax(280px,390px) minmax(0,1fr);gap:20px;align-items:start;
  h2{color:#10263f;font:22px/1.2 var(--font-serif);margin:0 0 7px}h3{color:#10263f;font:18px/1.25 var(--font-serif);margin:0 0 6px}p{color:#68737d;font-size:12px;line-height:1.55}
  label{display:block;color:#10263f;font-size:11px;font-weight:700;margin:13px 0 5px}input,select,textarea{width:100%;padding:10px 11px;border:1px solid #dcd7cf;border-radius:6px;background:#fff;color:#10263f;font:inherit;font-size:12px}
  textarea{min-height:70px;resize:vertical}.notice{grid-column:1/-1;color:#922b40;background:#f9ecef;padding:10px 12px;border-radius:6px;font-size:12px}
  .list{display:grid;gap:12px}.document{padding:18px 20px;border:1px solid #e6e1d9;border-radius:9px;background:#fffdf9}.document small{color:#77818a;font-size:10px}.revision{padding:13px 0;border-top:1px solid #e6e1d9}.revision strong{color:#10263f;font-size:12px}.status{display:inline-block;margin-left:8px;color:#7d263b;font-size:10px;font-weight:700}
  .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:9px}.actions button{min-height:34px}.file-link{display:inline-flex;align-items:center;min-height:34px;padding:8px 12px;border:1px solid #10263f;border-radius:5px;color:#10263f;font-size:12px;font-weight:700;text-decoration:none}.file-link:hover{text-decoration:underline}.upload{max-width:320px;margin-top:8px}.history{margin-top:7px;color:#65717b;font-size:11px}
  @media(max-width:980px){grid-template-columns:1fr}
`;

export default function DocumentsConnected(){
  const [role,setRole]=useState("");const [name,setName]=useState("");const [membershipId,setMembershipId]=useState("");
  const [projectRoles,setProjectRoles]=useState<Array<{projectId:string;role:string}>>([]);
  const [projects,setProjects]=useState<Project[]>([]);const [projectId,setProjectId]=useState("");
  const [documents,setDocuments]=useState<Document[]>([]);const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");
  const [newTitle,setNewTitle]=useState("");const [documentType,setDocumentType]=useState<typeof types[number]>("architectural");
  const [existingId,setExistingId]=useState("");const [revisionNote,setRevisionNote]=useState("");
  const [file,setFile]=useState<File|null>(null);const fileInput=useRef<HTMLInputElement>(null);
  const [recoveryFiles,setRecoveryFiles]=useState<Record<string,File>>({});
  const [reviewNotes,setReviewNotes]=useState<Record<string,string>>({});
  const [fileLinks,setFileLinks]=useState<Record<string,{url:string;expiresAt:number}>>({});
  const [fileBusyId,setFileBusyId]=useState("");
  const [externalParty,setExternalParty]=useState<Record<string,string>>({});
  const [externalKind,setExternalKind]=useState<Record<string,"client"|"consultant">>({});
  const [evidenceId,setEvidenceId]=useState<Record<string,string>>({});
  const load=useCallback(async(id:string)=>{
    if(!id){setDocuments([]);setLoading(false);return}
    setLoading(true);
    try{
      const response=await fetch(`/api/projects/${id}?view=documents`,{cache:"no-store"});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Could not load documents.");
      setDocuments(result.data||[]);
    }catch(error){setNotice(error instanceof Error?error.message:"Could not load documents.")}
    finally{setLoading(false)}
  },[]);
  useEffect(()=>{
    let active=true;
    (async()=>{
      try{
        const [meResponse,projectsResponse]=await Promise.all([fetch("/api/auth/me",{cache:"no-store"}),fetch("/api/projects?view=role_projects&roles=project_manager,site_manager,site_engineer,architect,structural_engineer",{cache:"no-store"})]);
        const [me,projectResult]=await Promise.all([meResponse.json(),projectsResponse.json()]);
        if(!meResponse.ok||!projectsResponse.ok)throw new Error(me.error?.message||projectResult.error?.message||"Could not open project documents.");
        if(!active)return;
        const membership=me.data.memberships?.[0];
        const primaryRole=membership?.role||"";
        const grants=(membership?.projectRoles||[]) as Array<{projectId:string;role:string}>;
        const available=((projectResult.data||[]) as Project[]).filter((project)=>
          ["super_admin","project_manager","site_manager","site_engineer","architect","structural_engineer"].includes(primaryRole)
          || grants.some((grant)=>grant.projectId===project.id&&["site_manager","site_engineer","architect","structural_engineer"].includes(grant.role)));
        const requestedProjectId=new URLSearchParams(window.location.search).get("projectId");
        setRole(primaryRole);setProjectRoles(grants);setMembershipId(membership?.id||"");setName(me.data.fullName||"");setProjects(available);
        setProjectId(available.find((project)=>project.id===requestedProjectId)?.id||available[0]?.id||"");
      }catch(error){if(active){setNotice(error instanceof Error?error.message:"Could not open project documents.");setLoading(false)}}
    })();return()=>{active=false};
  },[]);
  useEffect(()=>{void load(projectId)},[projectId,load]);
  const post=async(payload:Record<string,unknown>)=>{
    const response=await fetch(`/api/projects/${projectId}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"Document action failed.");return result.data as Revision;
  };
  const getFileLink=async(revisionId:string)=>{
    setFileBusyId(revisionId);setNotice("");
    try{
      const response=await fetch(`/api/projects/${projectId}?view=document_file&revisionId=${revisionId}`,{cache:"no-store"});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||"This document is unavailable.");
      const url=result.data.url as string;
      setFileLinks(current=>({...current,[revisionId]:{url,expiresAt:Date.now()+50000}}));
      window.setTimeout(()=>setFileLinks(current=>{
        if(current[revisionId]?.url!==url)return current;
        const next={...current};delete next[revisionId];return next;
      }),50000);
    }catch(error){setNotice(error instanceof Error?error.message:"Could not open the document.")}
    finally{setFileBusyId("")}
  };
  const upload=async(revisionId:string,selected:File)=>{
    const form=new FormData();form.append("file",selected);
    const response=await fetch(`/api/projects/${projectId}?revisionId=${revisionId}`,{method:"PUT",body:form});
    const result=await response.json();if(!response.ok&&result.error?.code!=="FILE_ALREADY_UPLOADED")throw new Error(result.error?.message||"Upload failed.");
    await post({action:"submit_document_revision",revisionId});
  };
  const create=async(event:React.FormEvent)=>{
    event.preventDefault();if(!file)return;setBusy(true);setNotice("");
    try{
      const revision=existingId
        ?await post({action:"add_document_revision",documentId:existingId,fileName:file.name,contentType:file.type,fileSize:file.size,revisionNote})
        :await post({action:"create_document",title:newTitle,documentType,fileName:file.name,contentType:file.type,fileSize:file.size,revisionNote});
      await upload(revision.id,file);
      setFile(null);if(fileInput.current)fileInput.current.value="";setNewTitle("");setRevisionNote("");setExistingId("");
      await load(projectId);setNotice("Revision uploaded and submitted for independent review.");
    }catch(error){await load(projectId);setNotice(error instanceof Error?error.message:"Could not finish the revision. Check the register for an unfinished upload.")}
    finally{setBusy(false)}
  };
  const recover=async(revisionId:string)=>{
    const selected=recoveryFiles[revisionId];if(!selected)return;setBusy(true);setNotice("");
    try{await upload(revisionId,selected);await load(projectId);setNotice("Upload completed and submitted for review.")}
    catch(error){setNotice(error instanceof Error?error.message:"Could not finish upload.")}
    finally{setBusy(false)}
  };
  const decide=async(revisionId:string,decision:"approved"|"changes_requested"|"rejected")=>{
    setBusy(true);setNotice("");
    try{
      await post({action:"decide_document_revision",revisionId,decision,comments:reviewNotes[revisionId]||"",externalPartyName:externalParty[revisionId]?.trim()||null,externalPartyKind:externalParty[revisionId]?.trim()?(externalKind[revisionId]||"client"):null,evidenceRevisionId:evidenceId[revisionId]||null});
      await load(projectId);setNotice("Review decision recorded with its history.");
    }catch(error){setNotice(error instanceof Error?error.message:"Could not record decision.")}
    finally{setBusy(false)}
  };
  const share=async(revisionId:string,visible:boolean)=>{
    setBusy(true);setNotice("");
    try{await post({action:"share_document_revision",revisionId,visible});await load(projectId);setNotice(visible?"Approved revision shared with the client.":"Client access to this revision removed.")}
    catch(error){setNotice(error instanceof Error?error.message:"Could not change client visibility.")}
    finally{setBusy(false)}
  };
  const evidence=documents.filter(document=>document.document_type==="other").flatMap(document=>document.document_revisions.filter(revision=>revision.uploaded_at).map(revision=>({id:revision.id,title:`${document.title} · revision ${revision.revision_number}`})));
  const currentRoles=new Set([role,...projectRoles.filter((grant)=>grant.projectId===projectId).map((grant)=>grant.role)]);
  const canReview=["super_admin","project_manager","site_engineer","architect"].some((candidate)=>currentRoles.has(candidate));
  const links=[
    {label:"Project Documents",href:projectId?`/ops/drawings?projectId=${encodeURIComponent(projectId)}`:"/ops/drawings"},
    ...(["super_admin","project_manager","site_manager","site_engineer"].some((candidate)=>currentRoles.has(candidate))&&projectId
      ?[{label:"Site Daily Diary",href:`/ops/site-diary?projectId=${encodeURIComponent(projectId)}`}]:[]),
  ];
  const navigation=role==="super_admin"?adminNavLinks:role==="project_manager"?projectManagerNavLinks:links;
  return <WorkspaceShell roleTitle={label(role||"Project Team")} userName={name||"UrbanCode"} links={navigation} badgeLabel="Design Coordination" headerTitle="Project Documents" headerSubtitle="Upload revisions, record decisions and share approved files." actions={<select aria-label="Project" value={projectId} onChange={event=>setProjectId(event.target.value)} style={{padding:9,border:"1px solid #e3ded6",borderRadius:7,background:"#fff"}}>{projects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}</select>}>
    <Layout>
      {notice&&<div className="notice" role="status">{notice}</div>}
      <Card><h2>New document or revision</h2><p>PDF or image, up to 20 MB. The reviewer must be a different person from the uploader.</p><form onSubmit={create}>
        <label htmlFor="existing-document">Document</label><select id="existing-document" value={existingId} onChange={event=>setExistingId(event.target.value)}><option value="">Create a new document</option>{documents.map(document=><option key={document.id} value={document.id}>{document.title}</option>)}</select>
        {!existingId&&<><label htmlFor="new-title">Title</label><input id="new-title" required minLength={1} maxLength={200} value={newTitle} onChange={event=>setNewTitle(event.target.value)}/><label htmlFor="new-type">Type</label><select id="new-type" value={documentType} onChange={event=>setDocumentType(event.target.value as typeof documentType)}>{types.map(type=><option key={type} value={type}>{label(type)}</option>)}</select></>}
        <label htmlFor="revision-note">Revision note (optional)</label><textarea id="revision-note" maxLength={2000} value={revisionNote} onChange={event=>setRevisionNote(event.target.value)}/>
        <label htmlFor="revision-file">File</label><input id="revision-file" ref={fileInput} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required onChange={event=>setFile(event.target.files?.[0]||null)}/>
        <div className="actions"><Button type="submit" variant="primary" disabled={busy||!projectId||!file||file.size>20971520}>{busy?"Working…":"Upload and submit"}</Button></div>
      </form></Card>
      <div className="list"><h2>Document register</h2>{loading&&<p>Loading documents…</p>}{!loading&&!documents.length&&<Card><p>No documents on this project yet.</p></Card>}
        {documents.map(document=><article className="document" key={document.id}><small>{label(document.document_type)}</small><h3>{document.title}</h3>{[...document.document_revisions].sort((a,b)=>b.revision_number-a.revision_number).map(revision=><div className="revision" key={revision.id}>
          <strong>Revision {revision.revision_number} · {revision.file_name}</strong><span className="status">{label(revision.status)}{revision.client_visible?" · shared with client":""}</span><p>{revision.revision_note||"No revision note"}</p>
          {revision.uploaded_at&&<div className="actions">{fileLinks[revision.id]&&fileLinks[revision.id].expiresAt>Date.now()
            ?<a className="file-link" href={fileLinks[revision.id].url} target="_blank" rel="noopener noreferrer">Open file</a>
            :<Button type="button" variant="outline" size="sm" disabled={fileBusyId===revision.id} onClick={()=>void getFileLink(revision.id)}>{fileBusyId===revision.id?"Preparing link…":"Get secure file link"}</Button>}</div>}
          {revision.status==="upload_pending"&&revision.uploaded_by===membershipId&&<div className="upload"><label htmlFor={`recovery-${revision.id}`}>Finish upload with the same file</label><input id={`recovery-${revision.id}`} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={event=>setRecoveryFiles(current=>({...current,[revision.id]:event.target.files?.[0] as File}))}/><div className="actions"><Button type="button" variant="outline" size="sm" disabled={busy||!recoveryFiles[revision.id]} onClick={()=>void recover(revision.id)}>Upload and submit</Button></div></div>}
          {revision.status==="pending_review"&&!canReview&&<p>Awaiting an authorized reviewer.</p>}
          {revision.status==="pending_review"&&canReview&&<><label htmlFor={`review-${revision.id}`}>Review notes</label><textarea id={`review-${revision.id}`} value={reviewNotes[revision.id]||""} onChange={event=>setReviewNotes(current=>({...current,[revision.id]:event.target.value}))} placeholder="Explain requested changes or rejection"/><label htmlFor={`external-${revision.id}`}>External decision by (optional)</label><input id={`external-${revision.id}`} value={externalParty[revision.id]||""} onChange={event=>setExternalParty(current=>({...current,[revision.id]:event.target.value}))} placeholder="Consultant or client name"/>{externalParty[revision.id]&&<><label htmlFor={`kind-${revision.id}`}>External party</label><select id={`kind-${revision.id}`} value={externalKind[revision.id]||"client"} onChange={event=>setExternalKind(current=>({...current,[revision.id]:event.target.value as "client"|"consultant"}))}><option value="client">Client</option><option value="consultant">Consultant</option></select><label htmlFor={`evidence-${revision.id}`}>Supporting document</label><select id={`evidence-${revision.id}`} value={evidenceId[revision.id]||""} onChange={event=>setEvidenceId(current=>({...current,[revision.id]:event.target.value}))}><option value="">Select uploaded evidence</option>{evidence.filter(item=>item.id!==revision.id).map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></>}
            {revision.uploaded_by===membershipId&&<p>An internal reviewer must be a different person. To record an external decision, name the party and select its uploaded supporting document.</p>}
            <div className="actions"><Button type="button" variant="primary" size="sm" disabled={busy||(revision.uploaded_by===membershipId&&!(externalParty[revision.id]?.trim()&&evidenceId[revision.id]))} onClick={()=>void decide(revision.id,"approved")}>Approve</Button><Button type="button" variant="outline" size="sm" disabled={busy||(revision.uploaded_by===membershipId&&!(externalParty[revision.id]?.trim()&&evidenceId[revision.id]))} onClick={()=>void decide(revision.id,"changes_requested")}>Request changes</Button><Button type="button" variant="outline" size="sm" disabled={busy||(revision.uploaded_by===membershipId&&!(externalParty[revision.id]?.trim()&&evidenceId[revision.id]))} onClick={()=>void decide(revision.id,"rejected")}>Reject</Button></div></>}
          {revision.status==="approved"&&<div className="actions"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void share(revision.id,!revision.client_visible)}>{revision.client_visible?"Remove client access":"Share with client"}</Button></div>}
          {revision.document_approval_events?.map(event=><div className="history" key={event.id}>{label(event.decision)} · {label(event.decision_source)} · {new Date(event.decided_at).toLocaleDateString("en-NG")}{event.comments?` · ${event.comments}`:""}</div>)}
        </div>)}</article>)}
      </div>
    </Layout>
  </WorkspaceShell>;
}
