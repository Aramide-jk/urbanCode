"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Button, Card } from "@/components";
import { cacheAssignedProjects, getCachedMaterialIssues, getCachedProjects, getOfflineReport, saveOfflineReport,
  syncPendingOfflineReports, type OfflineReport, type OfflineReportPayload } from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import MaterialRequestDraft from "./MaterialRequestDraft";
import ReportMaterialEntries, { type MaterialEntry } from "./ReportMaterialEntries";
import { LuTriangleAlert, LuArrowRight, LuBrickWall, LuCalendarDays, LuCamera, LuClipboardCheck, LuCloud, LuCloudSun, LuCloudUpload, LuHammer, LuHardHat, LuInfo, LuLayers, LuMinus, LuPlus, LuShieldCheck, LuSun, LuTrash2, LuUsers, LuBuilding2, LuFolderOpen } from "react-icons/lu";

type TradeKey = "masons" | "carpenters" | "steelFixers" | "generalLabour";
type WorkforceTrade = { key: string; title: string; activity: string; icon: typeof LuBrickWall };
type ReportFields = {
  tasks: string;
  challenges: string;
  safety: string;
  weather: string;
  temperature: string;
  reportedPhase: string;
  reportedProgress: string;
  workforce: Record<string, number>;
  customTrades: WorkforceTrade[];
  hiddenTrades: string[];
};
type SelectedPhoto = { id: string; file: File; preview: string; uploaded: boolean };
type ProjectRow = { id:string; title:string; location:string; category:string; services_delivered:string; status:string };
type MemberRow = { id:string; membershipId:string|null; name:string; role:string; roleTitle:string; projectRoles?:Array<{projectId:string;role:string}> };

const emptyReport: ReportFields = {
  tasks: "", challenges: "", safety: "", weather: "", temperature: "", reportedPhase: "", reportedProgress: "",
  workforce: { masons: 0, carpenters: 0, steelFixers: 0, generalLabour: 0 },
  customTrades: [],
  hiddenTrades: [],
};
const taskHints = {
  tasks: "Finished erecting formwork for 12 columns on Grid Lines A–D. Applied mold release oil. Tied 10mm stirrups at 150mm centers with 16mm main bars; checked plumb alignment.",
  challenges: "Public power outage from 10:00am to 2:00pm. Site diesel generator ran 4 hours.",
  safety: "All personnel wearing PPE helmets and safety boots. Concrete slump test verified at 75mm.",
};
const tradeCards: { key: TradeKey; title: string; activity: string; icon: typeof LuBrickWall }[] = [
  { key: "masons", title: "Masons", activity: "Laying 9-inch perimeter blocks", icon: LuBrickWall },
  { key: "carpenters", title: "Carpenters", activity: "Column shuttering", icon: LuHammer },
  { key: "steelFixers", title: "Steel Fixers", activity: "Bending 10mm stirrups", icon: LuLayers },
  { key: "generalLabour", title: "General Labour", activity: "Batching & handling", icon: LuHardHat },
];
const localDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
};
const readableDate = (date: string) => date ? new Intl.DateTimeFormat("en-NG", { day:"numeric", month:"long", year:"numeric" }).format(new Date(`${date}T12:00:00`)) : "Select a report date";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const Page = styled.div`
  display:grid;gap:18px;min-width:0;
  h2{color:#10263f;font:24px/1.2 var(--font-serif)}
  .support{margin-top:4px;color:#6d7781;font-size:12px;line-height:1.45}
`;
const DateControl = styled.label`
  display:inline-flex;align-items:center;gap:9px;padding:9px 12px;border:1px solid #e3ded6;border-radius:7px;background:#fffdf9;color:#243648;
  svg{width:18px;height:18px;color:#596b7a;flex:none} input{width:136px;border:0;background:transparent;color:inherit;font-size:12px;outline:none}
  @media(max-width:480px){padding:8px 9px;input{width:120px;font-size:11px}}
`;
const ProjectBanner = styled.section`
  display:grid;grid-template-columns:1.4fr 1fr 1fr;align-items:stretch;overflow:hidden;border-radius:10px;background:#10263f;color:#fff;
  .segment{display:flex;align-items:center;gap:15px;min-width:0;padding:19px 22px}
  .segment+.segment{border-left:1px solid rgba(255,255,255,.2)}
  .icon{width:26px;height:26px;flex:none;color:#d9e2e8}.weather-icon{color:#e6b24e}
  .segment-copy{min-width:0}.label{display:block;color:#aab8c5;font-size:9px;font-weight:750;letter-spacing:.14em;text-transform:uppercase}
  strong{display:block;margin-top:3px;color:#fff;font-size:15px;line-height:1.35;font-weight:650}.sub{display:block;margin-top:3px;color:#c3ccd4;font-size:11px;line-height:1.4}
  .weather-fields{display:flex;align-items:center;gap:8px;margin-top:3px}.weather-fields input{min-width:0;width:105px;border:0;border-bottom:1px solid rgba(255,255,255,.25);padding:3px 1px;background:transparent;color:#fff;font-size:12px;outline:none}.weather-fields input::placeholder{color:#d4dce2}.weather-fields input:focus{border-color:#fff}.weather-fields .temp{width:50px}
  @media(max-width:850px){grid-template-columns:1fr;.segment{padding:15px 18px}.segment+.segment{border-left:0;border-top:1px solid rgba(255,255,255,.18)}}
`;
const SectionHeading = styled.div`
  display:flex;align-items:flex-end;justify-content:space-between;gap:14px;margin-bottom:12px;
  .total{display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:7px;background:#f5e8eb;color:#7d263b;font-size:12px;font-weight:750;white-space:nowrap}
  .total svg{width:17px;height:17px}
  @media(max-width:560px){align-items:flex-start;flex-direction:column}.total{align-self:flex-start}
`;
const WorkforceGrid = styled.div`
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;
  @media(max-width:1050px){grid-template-columns:repeat(2,minmax(0,1fr))}
  @media(max-width:520px){gap:9px}
  @media(max-width:370px){grid-template-columns:1fr}
`;
const WorkforceCard = styled.div`
  min-width:0;min-height:132px;padding:14px 15px 12px;border:1px solid #e8e3dc;border-bottom:3px solid #4b8a62;border-radius:8px;background:#fffdf9;
  .head{display:flex;align-items:center;gap:10px}.icon{width:22px;height:22px;color:#7d263b;flex:none}.title{color:#10263f;font-size:13px;font-weight:750}.activity{margin:3px 0 12px 32px;color:#6c7680;font-size:10px;line-height:1.35}
  .counter{display:flex;align-items:center;justify-content:space-between;gap:8px}.number{color:#10263f;font:30px/1 var(--font-serif);font-weight:600}.controls{display:flex;gap:6px}.controls button{width:37px;height:36px;border:0;border-radius:7px;background:#efede9;color:#10263f;display:grid;place-items:center;cursor:pointer}.controls button:hover:not(:disabled){background:#e5e0d8}.controls button:disabled{opacity:.45;cursor:not-allowed}.controls svg{width:18px;height:18px;stroke-width:2.5}
  .head{position:relative;padding-right:24px}.removeTrade{position:absolute;right:0;top:-3px;width:25px;height:25px;border:0;border-radius:5px;background:#f5e8eb;color:#7d263b;display:grid;place-items:center;cursor:pointer}.removeTrade:hover{background:#efd9df}.removeTrade svg{width:14px;height:14px}
  @media(max-width:520px){padding:11px 10px;min-height:122px;.controls button{width:40px;height:40px}.activity{margin-bottom:8px}}
`;
const AddTradePanel = styled.form`
  display:grid;grid-template-columns:minmax(150px,1fr) minmax(180px,1.4fr) auto;gap:9px;align-items:end;margin-top:12px;padding:13px;border:1px solid #e8e3dc;border-radius:8px;background:#fffdf9;
  label{display:grid;gap:5px;color:#344657;font-size:10px;font-weight:700}input{width:100%;min-width:0;padding:9px 10px;border:1px solid #dcd7cf;border-radius:6px;background:#fff;color:#203244;font-size:12px;outline:none}input:focus{border-color:#7d263b;box-shadow:0 0 0 3px rgba(125,38,59,.1)}
  @media(max-width:620px){grid-template-columns:1fr 1fr}.submit{grid-column:1/-1;justify-self:start}
  @media(max-width:420px){grid-template-columns:1fr}
`;
const Panel = styled(Card)`
  padding:18px 20px;border:1px solid #e7e2da;border-radius:9px;background:#fffdf9;box-shadow:none;
  @media(max-width:560px){padding:15px 13px}
`;
const Field = styled.label`
  display:flex;align-items:center;gap:7px;margin-bottom:6px;color:#233649;font-size:11px;font-weight:750;
  svg{width:16px;height:16px;color:#7d263b;flex:none}.required{color:#a12743;margin-left:2px}
`;
const TextArea = styled.textarea`
  display:block;width:100%;min-height:89px;resize:vertical;padding:11px 12px;border:1px solid #dcd7cf;border-radius:7px;background:#fff;color:#203244;font-size:12px;line-height:1.55;outline:none;transition:border-color .15s,box-shadow .15s;
  &::placeholder{color:#949ba1}&:focus{border-color:#7d263b;box-shadow:0 0 0 3px rgba(125,38,59,.11)}
`;
const LogGrid = styled.div`
  display:grid;grid-template-columns:1fr 1fr;gap:15px 16px;
  .full{grid-column:1/-1}
  @media(max-width:650px){grid-template-columns:1fr;.full{grid-column:auto}}
`;
const ProgressFields = styled.div`
  display:grid;grid-template-columns:2fr 1fr;gap:12px;margin-top:16px;
  input{width:100%;min-width:0;padding:10px 12px;border:1px solid #dcd7cf;border-radius:7px;background:#fff;color:#203244;font-size:12px;outline:none}
  input:focus{border-color:#7d263b;box-shadow:0 0 0 3px rgba(125,38,59,.11)}
  @media(max-width:520px){grid-template-columns:1fr}
`;
const PhotoLayout = styled.div`
  display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.08fr);gap:20px;align-items:stretch;margin-top:13px;
  @media(max-width:850px){grid-template-columns:1fr}
`;
const DropZone = styled.div<{ $dragging:boolean }>`
  min-height:170px;height:100%;padding:20px;border:1px dashed ${(p)=>p.$dragging?"#7d263b":"#cfc9c1"};border-radius:8px;background:${(p)=>p.$dragging?"#f8eff1":"#fbfaf7"};display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;transition:background .15s,border-color .15s;
  .cloud{width:31px;height:31px;color:#7d263b}.title{margin-top:8px;color:#182b3d;font-size:13px;font-weight:700}.hint{margin-top:4px;color:#717b84;font-size:10px;line-height:1.4}.buttons{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap;justify-content:center}
  @media(max-width:480px){padding:18px 12px;min-height:160px}
`;
const PhotosPane = styled.div`
  min-width:0;padding-left:19px;border-left:1px solid #e8e3dc;
  .title-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:2px 0 10px;color:#27394a;font-size:12px;font-weight:750}.title-row small{color:#76818a;font-size:10px;font-weight:500}
  .empty{min-height:130px;display:grid;place-items:center;padding:20px;border:1px solid #eeeae4;border-radius:7px;color:#78828a;text-align:center;font-size:11px;line-height:1.5}
  @media(max-width:850px){padding:15px 0 0;border-left:0;border-top:1px solid #e8e3dc}
`;
const PhotoGrid = styled.div`
  display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;
  .thumb{position:relative;overflow:hidden;aspect-ratio:1.45;border-radius:7px;background:#ede9e2;border:1px solid #e3ded6}.thumb img{width:100%;height:100%;object-fit:cover;display:block}
  .remove{position:absolute;top:6px;right:6px;width:30px;height:30px;border:1px solid rgba(16,38,63,.12);border-radius:50%;display:grid;place-items:center;background:rgba(255,253,249,.95);color:#193045;cursor:pointer}.remove:hover{color:#7d263b}.remove svg{width:15px;height:15px}
  @media(max-width:480px){grid-template-columns:repeat(2,minmax(0,1fr))}
`;
const SubmitRow = styled.div`
  display:flex;align-items:center;justify-content:space-between;gap:16px;padding:2px 2px 12px;
  .info{display:flex;align-items:flex-start;gap:9px;max-width:510px;color:#69747d;font-size:11px;line-height:1.5}.info svg{width:17px;height:17px;flex:none;color:#7d263b;margin-top:1px}
  .actions{display:flex;gap:9px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
  @media(max-width:680px){align-items:stretch;flex-direction:column;padding:0 0 10px;.actions{display:grid;grid-template-columns:1fr 1fr}.actions button{width:100%}}
  @media(max-width:390px){.actions{grid-template-columns:1fr}}
`;
const Notice = styled.div<{ $error?:boolean }>`
  margin:0 2px 4px;padding:10px 12px;border-radius:6px;background:${p=>p.$error?"#fbebeb":"#e8f2eb"};color:${p=>p.$error?"#9c2424":"#275b3d"};font-size:11px;line-height:1.45;
`;
const SubmissionComplete = styled.section`
  padding:22px 24px;border:1px solid #c8dfce;border-radius:9px;background:#f0f7f1;color:#275b3d;
  h2{margin:0 0 8px;color:#173c29;font:24px/1.2 var(--font-serif)}
  p{margin:0;color:#436b52;font-size:13px;line-height:1.6}
  .date{margin-top:14px;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase}
  @media(max-width:600px){padding:18px 16px}
`;
const LoadingState = styled.div`
  min-height:220px;display:grid;place-items:center;padding:24px;color:#637383;font-size:14px;text-align:center;
`;

export default function SiteDiaryRedesign() {
  const [workspaceLoading,setWorkspaceLoading]=useState(true);
  const [employee,setEmployee]=useState<MemberRow|null>(null);
  const [projects,setProjects]=useState<ProjectRow[]>([]);
  const [projectId,setProjectId]=useState("");
  const project=projects.find((item)=>item.id===projectId)||null;
  const hasProjectAccess=Boolean(employee&&project&&uuidPattern.test(project.id));
  const effectiveRoles=new Set([employee?.role,...(employee?.projectRoles||[]).filter((grant)=>grant.projectId===projectId).map((grant)=>grant.role)]);
  const canEdit=hasProjectAccess&&["site_manager","site_engineer","project_manager","super_admin"].some((role)=>effectiveRoles.has(role));
  const canManageInventory=hasProjectAccess&&["site_manager","project_manager","super_admin"].includes(employee!.role);
  const canViewDrawings=hasProjectAccess&&["architect","structural_engineer","site_engineer","site_manager","project_manager","super_admin"].some((role)=>effectiveRoles.has(role));
  const canViewQs=hasProjectAccess&&["quantity_surveyor","project_manager","super_admin"].includes(employee!.role);
  const [reportDate,setReportDate]=useState(localDate);
  const [fields,setFields]=useState<ReportFields>(emptyReport);
  const [materialEntries,setMaterialEntries]=useState<MaterialEntry[]>([]);
  const [showTradeForm,setShowTradeForm]=useState(false);
  const [tradeName,setTradeName]=useState("");
  const [tradeActivity,setTradeActivity]=useState("");
  const [selectedPhotos,setSelectedPhotos]=useState<SelectedPhoto[]>([]);
  const [notice,setNotice]=useState("");
  const [isError,setIsError]=useState(false);
  const [fileFeedback,setFileFeedback]=useState("");
  const [dragging,setDragging]=useState(false);
  const [submitted,setSubmitted]=useState(false);
  const [correctionNote,setCorrectionNote]=useState("");
  const [loadedReportKey,setLoadedReportKey]=useState("");
  const [syncStatus,setSyncStatus]=useState<OfflineReport["syncStatus"]|null>(null);
  const [busy,setBusy]=useState(false);
  const fileInput=useRef<HTMLInputElement>(null);
  const cameraInput=useRef<HTMLInputElement>(null);
  const tasksInput=useRef<HTMLTextAreaElement>(null);
  const photoRef=useRef<SelectedPhoto[]>([]);

  const reportKey = employee && project ? `${employee.id}:${project.id}:${reportDate}` : "";
  const totalWorkers=useMemo(()=>Object.values(fields.workforce).reduce((sum,count)=>sum+count,0),[fields.workforce]);
  const dateLabel=readableDate(reportDate);
  const diaryLoading=workspaceLoading||Boolean(reportKey&&loadedReportKey!==reportKey);
  const WeatherIcon=fields.weather.toLowerCase().includes("sun")?LuSun:fields.weather?LuCloudSun:LuCloud;

  useEffect(()=>{photoRef.current=selectedPhotos},[selectedPhotos]);
  useEffect(()=>()=>photoRef.current.forEach((photo)=>URL.revokeObjectURL(photo.preview)),[]);
  useEffect(()=>{
    let active=true;
    (async()=>{
      try{
        const [meResponse,projectsResponse]=await Promise.all([fetch("/api/auth/me",{cache:"no-store"}),fetch("/api/projects?view=role_projects&roles=project_manager,site_manager,site_engineer",{cache:"no-store"})]);
        const me=await meResponse.json();const projectResult=await projectsResponse.json();
        if(!meResponse.ok||!projectsResponse.ok)throw new Error(me.error?.message||projectResult.error?.message||"Could not load assigned projects.");
        if(!active)return;
        const membership=me.data.memberships?.[0];
        if(!membership)throw new Error("This account has no active UrbanCode membership.");
        const person:MemberRow={id:me.data.id,membershipId:membership.id,name:me.data.fullName||"Site team member",role:membership.role,roleTitle:membership.role.replaceAll("_"," "),projectRoles:membership.projectRoles||[]};
        const assigned=((projectResult.data||[]) as ProjectRow[]).filter((item)=>
          ["site_manager","site_engineer","project_manager","super_admin"].includes(person.role)
          || person.projectRoles?.some((grant)=>grant.projectId===item.id&&["site_manager","site_engineer"].includes(grant.role)));
        localStorage.setItem("urbancode_offline_user_id",person.id);
        localStorage.setItem("urbancode_offline_role",person.role);
        localStorage.setItem("urbancode_offline_membership_id",membership.id);
        await cacheAssignedProjects(person.id,assigned.map((item)=>({id:item.id,title:item.title,location:item.location,status:item.status})));
        const requestedProjectId=new URLSearchParams(window.location.search).get("projectId");
        setEmployee(person);setProjects(assigned);setProjectId(assigned.find((item)=>item.id===requestedProjectId)?.id||assigned[0]?.id||"");
        if(!assigned.length)showNotice("No project is assigned to this account yet.",true);
        setWorkspaceLoading(false);
      }catch(error){
        if(!active)return;
        const userId=localStorage.getItem("urbancode_offline_user_id");
        if(!navigator.onLine&&userId){
          const offlineSession=await createClient().auth.getSession().catch(()=>null);
          if(offlineSession?.data.session?.user.id!==userId||(offlineSession?.data.session?.expires_at||0)*1000<=Date.now()){
            showNotice("Sign in online before opening saved site reports on this device.",true);
            return;
          }
          const cached=await getCachedProjects(userId).catch(()=>[]);
          if(!active)return;
          const cachedRole=localStorage.getItem("urbancode_offline_role")||"site_engineer";
          setEmployee({id:userId,membershipId:localStorage.getItem("urbancode_offline_membership_id"),name:"Site team member",role:cachedRole,roleTitle:cachedRole.replaceAll("_"," ")});
          setProjects(cached.map((item)=>({...item,category:"Project",services_delivered:"Previously synchronized project"})));
          setProjectId(cached[0]?.id||"");
          showNotice("Working offline. Project details are from the last successful synchronization.");
        }else showNotice(error instanceof Error?error.message:"Could not load this workspace.",true);
        setWorkspaceLoading(false);
      }
    })();
    return()=>{active=false};
  },[]);
  useEffect(()=>{
    setLoadedReportKey("");
    setSelectedPhotos((current)=>{current.forEach((photo)=>URL.revokeObjectURL(photo.preview));return []});
    setNotice("");setIsError(false);
    setCorrectionNote("");
    setMaterialEntries([]);
    if(!reportKey){setFields(emptyReport);setSubmitted(false);setSyncStatus(null);return}
    let active=true;
    getOfflineReport(employee!.id,project!.id,reportDate).then(async(saved)=>{
      if(!active)return;
      if(saved?.syncStatus==="conflict"&&!saved.serverReportId&&navigator.onLine){
        const response=await fetch(`/api/projects/${project!.id}/daily-reports?reportDate=${encodeURIComponent(reportDate)}`,{cache:"no-store"});
        const result=await response.json().catch(()=>({}));
        const server=result.data;
        if(response.ok&&server?.status==="draft"&&server.idempotency_key){
          const materialResponse=await fetch(`/api/daily-reports/${server.id}/materials`,{cache:"no-store"});
          const materialResult=await materialResponse.json().catch(()=>({}));
          if(materialResponse.ok){
            saved={...saved,idempotencyKey:server.idempotency_key,serverReportId:server.id,serverUpdatedAt:server.updated_at,serverMaterialsRevision:Number(materialResult.data?.revision)||0,serverPayload:null,syncStatus:"pending_sync",lastError:null,retryCount:0,nextRetryAt:0,updatedAt:new Date().toISOString()};
            await saveOfflineReport(saved);
            showNotice("Reconnected this saved report to the existing server draft. Your device copy is being synchronized.");
          }
        }
      }
      if(!saved&&navigator.onLine){
        const response=await fetch(`/api/projects/${project!.id}/daily-reports?reportDate=${encodeURIComponent(reportDate)}`,{cache:"no-store"});
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(result.error?.message||"Could not load the server report for this date.");
        const server=result.data;
        if(server){
          const materialResponse=await fetch(`/api/daily-reports/${server.id}/materials`,{cache:"no-store"});
          const materialResult=await materialResponse.json().catch(()=>({}));
          if(!materialResponse.ok)throw new Error(materialResult.error?.message||"Could not load the report materials.");
          const workforce=(server.daily_report_workforce||[]).map((item:{trade_name:string;activity_description:string;headcount:number})=>({tradeName:item.trade_name,activityDescription:item.activity_description,headcount:Number(item.headcount)||0}));
          const materials=(materialResult.data?.materials||[]).map((item:{material_id:string;material_issue_id:string|null;quantity:number;notes:string})=>({materialId:item.material_id,issueId:item.material_issue_id,quantity:Number(item.quantity),notes:item.notes||""}));
          const payload:OfflineReportPayload={activities:server.activities||"",challenges:server.challenges||"",safetyObservations:server.safety_observations||"",weather:server.weather||"",temperatureC:server.temperature_c==null?null:Number(server.temperature_c),reportedPhase:server.reported_phase||null,reportedProgressPercentage:server.reported_progress_percentage==null?null:Number(server.reported_progress_percentage),workforce,materials};
          const restored:OfflineReport={localId:crypto.randomUUID(),userId:employee!.id,projectId:project!.id,reportDate,idempotencyKey:server.idempotency_key,payload,photos:[],syncStatus:"synced",submitAfterSync:server.status!=="draft",serverReportId:server.id,serverUpdatedAt:server.updated_at,serverMaterialsRevision:Number(materialResult.data?.revision)||0,serverPayload:payload,retryCount:0,nextRetryAt:0,lastError:null,updatedAt:new Date().toISOString()};
          await saveOfflineReport(restored);
          saved=restored;
          if(server.status!=="draft")showNotice(`This report is already ${String(server.status).replaceAll("_"," ")} and is locked for editing.${server.daily_report_photos?.length?` ${server.daily_report_photos.length} saved photo${server.daily_report_photos.length===1?"":"s"} remain attached.`:""}`);
          else if(server.daily_report_photos?.length)showNotice(`Restored the server draft. ${server.daily_report_photos.length} previously uploaded photo${server.daily_report_photos.length===1?"":"s"} remain attached.`);
        }
      }
      if(saved&&navigator.onLine&&saved.serverReportId){
        const response=await fetch(`/api/projects/${project!.id}/daily-reports?reportDate=${encodeURIComponent(reportDate)}`,{cache:"no-store"});
        const result=await response.json().catch(()=>({}));
        if(response.ok&&result.data?.id===saved.serverReportId&&result.data.status==="correction_requested"){
          const note=String(result.data.latest_review?.comments||"").trim();
          setCorrectionNote(note);
          saved={...saved,submitAfterSync:false,syncStatus:"synced",serverUpdatedAt:result.data.updated_at,updatedAt:new Date().toISOString()};
          await saveOfflineReport(saved);
        }
      }
      if(!saved){setFields(emptyReport);setSubmitted(false);setSyncStatus(null);setLoadedReportKey(reportKey);return}
      const trades=saved.payload.workforce;
      setMaterialEntries(saved.payload.materials ?? []);
      const custom=trades.filter((trade)=>!tradeCards.some((card)=>card.title===trade.tradeName)).map((trade)=>({key:`custom-${trade.tradeName}`,title:trade.tradeName,activity:trade.activityDescription,icon:LuHardHat}));
      setFields({tasks:saved.payload.activities,challenges:saved.payload.challenges,safety:saved.payload.safetyObservations,weather:saved.payload.weather,temperature:saved.payload.temperatureC?.toString()||"",reportedPhase:saved.payload.reportedPhase||"",reportedProgress:saved.payload.reportedProgressPercentage?.toString()||"",workforce:Object.fromEntries([...tradeCards.map((card)=>[card.key,trades.find((trade)=>trade.tradeName===card.title)?.headcount||0] as const),...custom.map((trade)=>[trade.key,trades.find((item)=>item.tradeName===trade.title)?.headcount||0] as const)]),customTrades:custom,hiddenTrades:tradeCards.filter((card)=>!trades.some((trade)=>trade.tradeName===card.title)).map((card)=>card.key)});
      setSelectedPhotos(saved.photos.map((photo)=>({id:photo.id,file:new File([photo.blob],photo.name,{type:photo.type}),preview:URL.createObjectURL(photo.blob),uploaded:photo.uploaded})));
      setSyncStatus(saved.syncStatus);setSubmitted(saved.submitAfterSync&&saved.syncStatus==="synced");
      if(saved.syncStatus!=="synced")showNotice(`Report ${saved.syncStatus.replaceAll("_"," ")}. ${saved.lastError||"It remains on this device until synchronized."}`,saved.syncStatus==="conflict");
      setLoadedReportKey(reportKey);
    }).catch(()=>{showNotice("Offline draft storage is unavailable on this device.",true);setLoadedReportKey(reportKey)});
    return()=>{active=false};
  },[reportKey]);
  useEffect(()=>{
    if(!employee)return;
    const userId=employee.id;
    const run=()=>{if(navigator.onLine)void syncPendingOfflineReports(userId).then(async(result)=>{
      if(!projectId)return;
      const current=await getOfflineReport(userId,projectId,reportDate);
      setSyncStatus(current?.syncStatus||null);
      if(current?.submitAfterSync&&current.syncStatus==="synced")setSubmitted(true);
      if(result.conflicts)showNotice("A report has a server conflict. Its local copy remains available for review.",true);
      else if(result.synced)showNotice("Pending site reports synchronized. Submitted reports await verification.");
    }).catch(()=>showNotice("Pending reports remain on this device. Synchronization will retry.",true))};
    run();
    const onVisibility=()=>{if(document.visibilityState==="visible")run()};
    const onMessage=(event:MessageEvent)=>{if(event.data?.type==="URBANCODE_SYNC_PENDING")run()};
    window.addEventListener("online",run);
    document.addEventListener("visibilitychange",onVisibility);
    navigator.serviceWorker?.addEventListener("message",onMessage);
    const timer=window.setInterval(run,30000);
    if(process.env.NODE_ENV === "production" && "serviceWorker" in navigator)void navigator.serviceWorker.register("/urbancode-sw.js").catch(()=>{});
    return()=>{window.removeEventListener("online",run);document.removeEventListener("visibilitychange",onVisibility);navigator.serviceWorker?.removeEventListener("message",onMessage);window.clearInterval(timer)};
  },[employee?.id,projectId,reportDate]);

  const updateCount=(key:string,change:number)=>setFields((current)=>({...current,workforce:{...current.workforce,[key]:Math.max(0,(current.workforce[key]||0)+change)}}));
  const addTrade=(event:React.FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    const title=tradeName.trim();
    if(!title)return;
    if([...tradeCards.filter((trade)=>!fields.hiddenTrades.includes(trade.key)),...fields.customTrades].some((trade)=>trade.title.toLocaleLowerCase()===title.toLocaleLowerCase())){showNotice(`“${title}” is already on this report.`,true);return}
    const key=`custom-${Date.now()}`;
    setFields((current)=>({...current,customTrades:[...current.customTrades,{key,title,activity:tradeActivity.trim()||"Additional site trade",icon:LuHardHat}],workforce:{...current.workforce,[key]:0}}));
    setTradeName("");setTradeActivity("");setShowTradeForm(false);showNotice(`${title} added to today’s workforce.`);
  };
  const removeTrade=(key:string)=>setFields((current)=>({...current,customTrades:current.customTrades.filter((trade)=>trade.key!==key),hiddenTrades:tradeCards.some((trade)=>trade.key===key)&&!current.hiddenTrades.includes(key)?[...current.hiddenTrades,key]:current.hiddenTrades,workforce:Object.fromEntries(Object.entries(current.workforce).filter(([tradeKey])=>tradeKey!==key))}));
  const showNotice=(message:string,error=false)=>{setNotice(message);setIsError(error)};

  const persistReport=async(submitAfterSync:boolean):Promise<boolean>=>{
    if(!canEdit||!employee||!project||!reportDate){showNotice("An assigned project and report date are required.",true);return false}
    if(submitAfterSync&&!fields.tasks.trim()){showNotice("Enter the work completed today before submitting the report.",true);tasksInput.current?.focus();return false}
    if(fields.temperature && (!Number.isFinite(Number(fields.temperature)) || Number(fields.temperature)<-20 || Number(fields.temperature)>60)){showNotice("Enter a temperature between −20°C and 60°C, or leave it blank.",true);return false}
    if(fields.reportedProgress && (!Number.isFinite(Number(fields.reportedProgress)) || Number(fields.reportedProgress)<0 || Number(fields.reportedProgress)>100)){showNotice("Enter overall progress between 0% and 100%, or leave it blank.",true);return false}
    setBusy(true);
    let savedLocally=false;
    try{
      const previous=await getOfflineReport(employee.id,project.id,reportDate);
      const visibleTrades=[...tradeCards.filter((trade)=>!fields.hiddenTrades.includes(trade.key)),...fields.customTrades];
      if(materialEntries.some((entry)=>!entry.materialId||!Number.isFinite(entry.quantity)||entry.quantity<=0||entry.quantity>999999999))throw new Error("Enter a valid positive quantity for each material.");
      if(submitAfterSync&&materialEntries.length){
        const issues=await getCachedMaterialIssues(employee.id,project.id);
        if(materialEntries.some((entry)=>!entry.issueId&&issues.some((issue)=>issue.material_id===entry.materialId
          && issue.recipient_membership_id===employee.membershipId
          && Number(issue.quantity)>Number(issue.consumed_quantity)+Number(issue.returned_quantity))))
          throw new Error("Link each material already issued to you before submitting this report. Refresh issued stock when online if the cached balance is out of date.");
      }
      const payload:OfflineReportPayload={materials:materialEntries,activities:fields.tasks.trim(),challenges:fields.challenges.trim(),safetyObservations:fields.safety.trim(),weather:fields.weather.trim(),temperatureC:fields.temperature?Number(fields.temperature):null,reportedPhase:fields.reportedPhase.trim()||null,reportedProgressPercentage:fields.reportedProgress===""?null:Number(fields.reportedProgress),workforce:visibleTrades.map((trade)=>({tradeName:trade.title,activityDescription:trade.activity,headcount:fields.workforce[trade.key]||0}))};
      const photos=selectedPhotos.map((photo)=>({id:photo.id,name:photo.file.name,type:photo.file.type,size:photo.file.size,blob:photo.file,uploaded:photo.uploaded,capturedAt:new Date().toISOString()}));
      const record:OfflineReport={localId:previous?.localId||crypto.randomUUID(),userId:employee.id,projectId:project.id,reportDate,idempotencyKey:previous?.idempotencyKey||crypto.randomUUID(),payload,photos,syncStatus:previous?.syncStatus==="conflict"?"conflict":payload.activities?"pending_sync":"local_draft",submitAfterSync:submitAfterSync||previous?.submitAfterSync||false,serverReportId:previous?.serverReportId||null,serverUpdatedAt:previous?.serverUpdatedAt||null,serverPayload:previous?.serverPayload||null,retryCount:0,nextRetryAt:0,lastError:previous?.syncStatus==="conflict"?previous.lastError:null,updatedAt:new Date().toISOString()};
      record.serverMaterialsRevision=previous?.serverMaterialsRevision??null;
      await saveOfflineReport(record);
      savedLocally=true;
      setSyncStatus(record.syncStatus);
      showNotice(record.syncStatus==="conflict"?"This draft conflicts with a server version. It remains saved on this device for review.":navigator.onLine?"Saved on this device. Synchronizing now…":"Saved on this device. Pending synchronization when connectivity returns.",record.syncStatus==="conflict");
      if(navigator.onLine&&record.syncStatus==="pending_sync"){
        const result=await syncPendingOfflineReports(employee.id);
        const updated=await getOfflineReport(employee.id,project.id,reportDate);
        setSyncStatus(updated?.syncStatus||null);
        setSubmitted(Boolean(updated?.submitAfterSync&&updated.syncStatus==="synced"));
        if(result.conflicts)showNotice("A server conflict needs review. This device kept the unsynchronized report.",true);
        else if(result.failed)showNotice(`Synchronization failed. ${updated?.lastError||"Please try again."} This device kept the report and will retry automatically.`,true);
        else if(updated?.syncStatus==="synced")showNotice(submitAfterSync?"Report submitted for review. Client progress changes only after approval.":"Draft synchronized with the server.");
        else if(updated?.syncStatus==="pending_sync")showNotice("Connected your saved report to the existing server draft. Synchronization will retry automatically.");
      }
    }catch(error){showNotice(error instanceof Error?error.message:"This device could not save the report.",true)}finally{setBusy(false)}
    return savedLocally;
  };
  const saveDraft=()=>{void persistReport(false)};
  const submitReport=()=>{
    if(!canEdit||!employee||!project||!reportDate){showNotice("You need an assigned project and report date to submit.",true);return}
    if(!fields.tasks.trim()){showNotice("Enter the work completed today before submitting the report.",true);tasksInput.current?.focus();return}
    void persistReport(true);
  };

  const addFiles=(fileList:FileList|null)=>{
    if(!fileList)return;
    if(!canEdit||submitted){setFileFeedback("This account cannot add photographs to this report.");return}
    const incoming=Array.from(fileList);const accepted:SelectedPhoto[]=[];const errors:string[]=[];
    for(const file of incoming){
      if(!["image/jpeg","image/png","image/webp"].includes(file.type)){errors.push(`${file.name}: choose a JPEG, PNG, or WebP image.`);continue}
      if(file.size>8*1024*1024){errors.push(`${file.name}: larger than the 8 MB limit.`);continue}
      if(selectedPhotos.length+accepted.length>=8){errors.push("You can select up to 8 photographs per report.");break}
      accepted.push({id:crypto.randomUUID(),file,preview:URL.createObjectURL(file),uploaded:false});
    }
    if(accepted.length)setSelectedPhotos((current)=>[...current,...accepted]);
    setFileFeedback(errors.join(" "));
    if(fileInput.current)fileInput.current.value="";if(cameraInput.current)cameraInput.current.value="";
  };
  const removePhoto=(id:string)=>setSelectedPhotos((current)=>{const removed=current.find((photo)=>photo.id===id);if(removed)URL.revokeObjectURL(removed.preview);return current.filter((photo)=>photo.id!==id)});
  const openIssueForm=async()=>{
    if(!employee||!project)return;
    if(!navigator.onLine){showNotice("Issue tracking requires internet. Keep recording the challenge in this offline report and submit the issue when connected.",true);return}
    if(!submitted && !(await persistReport(false)))return;
    const saved=await getOfflineReport(employee.id,project.id,reportDate).catch(()=>null);
    const target=new URL("/ops/issues",window.location.origin);
    target.searchParams.set("projectId",project.id);
    if(saved?.syncStatus==="synced"&&saved.serverReportId)target.searchParams.set("reportId",saved.serverReportId);
    window.location.assign(target.toString());
  };

  const links=[
    {label:"Site Daily Diary",href:"/ops/site-diary",allowed:canEdit},
    {label:"Site Issues",href:"/ops/issues",allowed:canEdit},
    {label:"Artisan Work",href:"/ops/artisans",allowed:canEdit},
    {label:"Material Inventory",href:"/ops/inventory",allowed:canManageInventory},
    {label:"Architectural Drawings",href:"/ops/drawings",allowed:canViewDrawings},
    {label:"QS Valuations & BOQ",href:"/ops/qs-valuations",allowed:canViewQs},
  ].filter((item)=>item.allowed).map((item)=>({label:item.label,href:projectId?`${item.href}?projectId=${encodeURIComponent(projectId)}`:item.href}));

  return <WorkspaceShell roleTitle={employee?.roleTitle||"Site Engineer"} userName={employee?.name||"Site team member"} userSubtitle={workspaceLoading?"Loading assigned project…":project?.title||"No project assigned"} links={links} badgeLabel="Site Supervision" headerTitle="Daily Site Diary" headerSubtitle="Record today’s activities, workforce and site progress." actions={<><select aria-label="Assigned project" value={projectId} onChange={(event)=>setProjectId(event.target.value)} disabled={!projects.length} style={{padding:9,border:"1px solid #e3ded6",borderRadius:7,background:"#fffdf9"}}>{projects.map((item)=><option key={item.id} value={item.id}>{item.title}</option>)}</select><DateControl><LuCalendarDays/><input aria-label="Report date" type="date" value={reportDate} max={localDate()} onChange={(event)=>setReportDate(event.target.value)} disabled={!canEdit}/></DateControl></>}>
    <Page>
      {diaryLoading ? <LoadingState role="status" aria-live="polite">Loading your assigned project and report…</LoadingState> : !project ? <Notice $error role="status">No project is assigned to this account yet. Ask an administrator to assign a project before creating a site diary.</Notice> : submitted ? <SubmissionComplete role="status">
        <h2>Daily report submitted</h2>
        <p>Your report has been sent for review. It remains on record, and its progress will be shared with the client after approval.</p>
        <p className="date">{project?.title || "Selected project"} · {dateLabel}</p>
      </SubmissionComplete> : <>
      {correctionNote&&<Notice $error role="alert"><strong>Correction requested by admin.</strong> {correctionNote} Update this report and submit it again.</Notice>}
      <ProjectBanner>
        <div className="segment"><LuBuilding2 className="icon"/><div className="segment-copy"><span className="label">Assigned project</span><strong>{hasProjectAccess?`${project!.title}, ${project!.location}`:"No assigned project"}</strong><span className="sub">{hasProjectAccess?`${project!.category} · ${project!.services_delivered}`:"Ask an administrator to assign a project to your account."}</span></div></div>
        <div className="segment"><LuCalendarDays className="icon"/><div className="segment-copy"><span className="label">Report date</span><strong>{dateLabel}</strong><span className="sub">Selected reporting day</span></div></div>
        <div className="segment"><WeatherIcon className="icon weather-icon"/><div className="segment-copy"><span className="label">Site conditions</span><div className="weather-fields"><input aria-label="Weather conditions" value={fields.weather} onChange={(e)=>setFields((current)=>({...current,weather:e.target.value}))} placeholder="Not recorded" disabled={!canEdit||submitted}/><input aria-label="Temperature in degrees Celsius" className="temp" type="number" min="-20" max="60" step="0.5" value={fields.temperature} onChange={(e)=>setFields((current)=>({...current,temperature:e.target.value}))} placeholder="—" disabled={!canEdit||submitted}/><span>°C</span></div><span className="sub">Enter observed weather and temperature</span></div></div>
      </ProjectBanner>

      <section>
        <SectionHeading><div><h2>Today’s workforce</h2><p className="support">Record the number of personnel on site by trade.</p><Button type="button" variant="outline" size="sm" icon={<LuPlus/>} onClick={()=>setShowTradeForm((shown)=>!shown)} disabled={!canEdit||submitted} style={{marginTop:10}}>{showTradeForm?"Cancel":"Add trade"}</Button></div><div className="total" aria-live="polite"><LuUsers/>{totalWorkers} {totalWorkers===1?"worker":"workers"} on site</div></SectionHeading>
        <WorkforceGrid>{[...tradeCards.filter((trade)=>!fields.hiddenTrades.includes(trade.key)),...fields.customTrades].map((trade)=>{const Icon=trade.icon;const count=fields.workforce[trade.key]||0;return <WorkforceCard key={trade.key}><div className="head"><Icon className="icon"/><span className="title">{trade.title}</span><button type="button" className="removeTrade" aria-label={`Remove ${trade.title} from this report`} title={`Remove ${trade.title} from this report`} onClick={()=>removeTrade(trade.key)} disabled={!canEdit||submitted}><LuTrash2/></button></div><p className="activity">{trade.activity}</p><div className="counter"><strong className="number" aria-live="polite">{count}</strong><div className="controls"><button type="button" aria-label={`Remove one ${trade.title}`} onClick={()=>updateCount(trade.key,-1)} disabled={!canEdit||submitted||count===0}><LuMinus/></button><button type="button" aria-label={`Add one ${trade.title}`} onClick={()=>updateCount(trade.key,1)} disabled={!canEdit||submitted}><LuPlus/></button></div></div></WorkforceCard>})}</WorkforceGrid>
        {showTradeForm&&<AddTradePanel onSubmit={addTrade}><label>Trade name<input autoFocus required maxLength={40} value={tradeName} onChange={(event)=>setTradeName(event.target.value)} placeholder="e.g. Plumber" disabled={!canEdit||submitted}/></label><label>Work description <span style={{fontWeight:400,color:"#78828a"}}>(optional)</span><input maxLength={80} value={tradeActivity} onChange={(event)=>setTradeActivity(event.target.value)} placeholder="e.g. Water supply pipe installation" disabled={!canEdit||submitted}/></label><Button className="submit" type="submit" variant="primary" size="sm" disabled={!canEdit||submitted||!tradeName.trim()}>Add to report</Button></AddTradePanel>}
      </section>

      <Panel>
        <h2>Construction log &amp; observations</h2><p className="support" style={{marginBottom:15}}>Document the day’s work, challenges and site observations.</p>
        <LogGrid>
          <div className="full"><Field htmlFor="tasks"><LuClipboardCheck/>Tasks completed today<span className="required" aria-hidden="true">*</span></Field><TextArea id="tasks" ref={tasksInput} required value={fields.tasks} onChange={(e)=>setFields((current)=>({...current,tasks:e.target.value}))} placeholder={taskHints.tasks} disabled={!canEdit||submitted}/></div>
          <div><Field htmlFor="challenges"><LuTriangleAlert/>Site challenges / delays</Field><TextArea id="challenges" value={fields.challenges} onChange={(e)=>setFields((current)=>({...current,challenges:e.target.value}))} placeholder={taskHints.challenges} disabled={!canEdit||submitted}/></div>
          <div><Field htmlFor="safety"><LuShieldCheck/>Safety &amp; quality observations</Field><TextArea id="safety" value={fields.safety} onChange={(e)=>setFields((current)=>({...current,safety:e.target.value}))} placeholder={taskHints.safety} disabled={!canEdit||submitted}/></div>
        </LogGrid>
        <Button type="button" variant="outline" size="sm" icon={<LuTriangleAlert/>} onClick={()=>void openIssueForm()} disabled={!canEdit} style={{marginTop:13}}>Report an issue</Button>
        <p className="support">Issue tracking needs internet. The current daily report is saved on this device before opening it.</p>
        <ProgressFields>
          <div><Field htmlFor="reported-phase">Construction phase</Field><input id="reported-phase" maxLength={120} value={fields.reportedPhase} onChange={(event)=>setFields((current)=>({...current,reportedPhase:event.target.value}))} placeholder="e.g. First floor slab" disabled={!canEdit||submitted}/></div>
          <div><Field htmlFor="reported-progress">Overall progress (%)</Field><input id="reported-progress" type="number" min="0" max="100" step="1" value={fields.reportedProgress} onChange={(event)=>setFields((current)=>({...current,reportedProgress:event.target.value}))} placeholder="e.g. 64" disabled={!canEdit||submitted}/></div>
        </ProgressFields>
        <p className="support" style={{marginTop:8}}>Progress becomes official after this report is synchronized and approved.</p>
      </Panel>

      <Panel>
        <h2>Site photographs</h2><p className="support">Upload evidence of today’s work (subject to executive approval).</p>
        <PhotoLayout>
          <DropZone $dragging={dragging} onDragOver={(e)=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={(e)=>{e.preventDefault();setDragging(false);addFiles(e.dataTransfer.files)}}>
            <LuCloudUpload className="cloud"/><strong className="title">Drag and drop photographs here</strong><span className="hint">JPEG, PNG, or WebP up to 8 MB each. Photos are saved on this device and uploaded during synchronization.</span>
            <input ref={fileInput} hidden type="file" accept="image/*" multiple onChange={(e)=>addFiles(e.target.files)}/><input ref={cameraInput} hidden type="file" accept="image/*" capture="environment" onChange={(e)=>addFiles(e.target.files)}/>
            <div className="buttons"><Button type="button" variant="outline" size="sm" icon={<LuFolderOpen/>} onClick={()=>fileInput.current?.click()} disabled={!canEdit||submitted}>Browse files</Button><Button type="button" variant="primary" size="sm" icon={<LuCamera/>} onClick={()=>cameraInput.current?.click()} disabled={!canEdit||submitted}>Take photo</Button></div>
          </DropZone>
          <PhotosPane><div className="title-row"><span>Selected photographs</span><small>{selectedPhotos.length} of 8</small></div>
            {selectedPhotos.length?<PhotoGrid>{selectedPhotos.map((photo)=><div className="thumb" key={photo.id}><img src={photo.preview} alt={photo.file.name}/><button type="button" className="remove" aria-label={`Remove ${photo.file.name}`} onClick={()=>removePhoto(photo.id)} disabled={!canEdit||submitted}><LuTrash2/></button></div>)}</PhotoGrid>:<div className="empty">No photographs selected yet.<br/>Selected image previews will appear here.</div>}
          </PhotosPane>
        </PhotoLayout>
        {fileFeedback&&<Notice $error role="alert" style={{marginTop:11}}>{fileFeedback}</Notice>}
      </Panel>

      {canEdit&&employee&&project&&<ReportMaterialEntries userId={employee.id} membershipId={employee.membershipId} projectId={project.id} entries={materialEntries} onChange={setMaterialEntries} disabled={submitted||busy}/>}
      {canEdit&&employee&&project&&<MaterialRequestDraft userId={employee.id} projectId={project.id}/>}

      {!canEdit&&<Notice $error role="alert">This account does not have permission to submit site reports for an assigned project. Authorized site-report access and project assignment are required.</Notice>}
      {syncStatus&&syncStatus!=="synced"&&<Notice $error={syncStatus==="conflict"} role="status">Sync status: {syncStatus.replaceAll("_"," ")}. Unsynchronized data remains on this device.</Notice>}
      {submitted&&<Notice role="status">This report was submitted for review. Official progress updates only after verification.</Notice>}
      {notice&&<Notice $error={isError} role={isError?"alert":"status"}>{notice}</Notice>}
      <SubmitRow><div className="info"><LuInfo/><span>Your report will be submitted for executive review. Only approved updates will be visible to clients.</span></div><div className="actions"><Button type="button" variant="outline" size="md" onClick={saveDraft} disabled={!canEdit||submitted||busy}>Save draft</Button><Button type="button" variant="primary" size="md" icon={<LuArrowRight/>} onClick={submitReport} disabled={!canEdit||submitted||busy}>{busy?"Saving…":"Submit daily report"}</Button></div></SubmitRow>
      </>}
    </Page>
  </WorkspaceShell>;
}
