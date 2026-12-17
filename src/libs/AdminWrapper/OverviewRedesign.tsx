"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import styled from "styled-components";
import { LuArrowRight, LuArrowUpRight, LuClipboardCheck, LuHardHat, LuPackage, LuUsers } from "react-icons/lu";
import { Button, Card } from "@/components";
import { WorkspaceShell } from "@/layouts";
import { adminNavLinks } from "./Overview";

export type ExecutiveProject = { id:string;title:string;location:string;status:string;client_name:string|null;site_engineer_name:string|null;current_phase:string;completion_percentage:number;target_completion:string|null;portal_active:boolean };
export type ExecutiveOverview = { as_of:string;active_sites_count:number;active_locations:string[];pending_updates_count:number;verified_workers_today:number;unverified_reports_today:number;low_stock_count:number;low_stock_preview:{material_name:string;location:string;quantity:number;reorder_level:number}[];open_critical_issues:number;projects:ExecutiveProject[] };
type Props = {data:ExecutiveOverview|null;userName:string;loadError:string|null};

const Dashboard = styled.div`
  display:grid; gap:20px; min-width:0;
  .error{padding:16px 18px;border:1px solid #e7b7c3;border-radius:9px;background:#fff5f6;color:#7d263b;font-size:12px}
`;
const KpiGrid = styled.div`
  display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:14px;
  @media(max-width:1050px){grid-template-columns:repeat(2,minmax(0,1fr))}
  @media(max-width:560px){grid-template-columns:1fr}
`;
const Kpi = styled(Link)<{ $tone:"green"|"wine"|"navy"|"amber" }>`
  --tone:${p=>p.$tone==="green"?"#2c6b48":p.$tone==="wine"?"#7d263b":p.$tone==="amber"?"#945d12":"#1a4f7a"};
  min-width:0; min-height:156px; padding:17px 18px 14px; display:flex; flex-direction:column; justify-content:space-between;
  border:1px solid #e8e3dc; border-bottom:3px solid var(--tone); border-radius:9px; background:#fffdf9; color:inherit;
  transition:transform .16s ease, box-shadow .16s ease;
  &:hover{transform:translateY(-2px);box-shadow:0 6px 18px rgba(16,38,63,.07)}
  .top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
  .label{max-width:190px;color:#51606e;font-size:10px;line-height:1.45;font-weight:750;letter-spacing:.11em;text-transform:uppercase}
  .icon{width:44px;height:44px;display:grid;place-items:center;flex:none;border-radius:10px;background:color-mix(in srgb,var(--tone) 10%,white);color:var(--tone)}
  .icon svg{width:22px;height:22px;stroke-width:1.8}
  strong{display:block;color:#10263f;font:26px/1.1 var(--font-serif);margin-top:10px}
  .detail{display:block;margin-top:5px;color:#596775;font-size:11px;line-height:1.4}
`;
const ProjectsCard = styled(Card)`
  padding:0; overflow:hidden; width:100%; min-width:0;
  .section-head{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:19px 21px 16px}
  h2{font-size:22px;line-height:1.2}
  .table-scroll{width:100%;overflow-x:auto;border-top:1px solid #ebe7e0}
  table{width:100%;min-width:920px;border-collapse:collapse;font-size:12px}
  th{padding:12px 14px;text-align:left;background:#f2f0eb;color:#586572;font-size:9px;font-weight:750;letter-spacing:.1em;text-transform:uppercase}
  td{padding:15px 14px;border-bottom:1px solid #e9e5df;vertical-align:middle;color:#344352}
  tbody tr:last-child td{border-bottom:0} tbody tr:hover{background:#fcfaf6}
  .project{font-weight:700;color:#10263f}.location{display:block;margin-top:4px;color:#737e87;font-size:10px}
  .phase{min-width:155px}.phase-name{display:flex;justify-content:space-between;gap:8px;margin-bottom:7px;color:#36495a;font-size:10px;font-weight:650}
  .track{height:6px;border-radius:99px;background:#e8e5df;overflow:hidden}.fill{height:100%;border-radius:inherit;background:#7d263b}
  .portal{display:inline-flex;align-items:center;gap:6px;font-size:10px;font-weight:700}.portal:before{content:"";width:7px;height:7px;border-radius:50%;background:#2c6b48}.portal.offline:before{background:#a3a9ae}
  .curate{white-space:nowrap}
  @media(max-width:620px){.section-head{align-items:flex-start;padding:16px;flex-direction:column}.section-head h2{font-size:20px}}
`;
const AttentionSection = styled.section`
  padding:18px 20px 20px;border:1px solid #e8e3dc;border-radius:9px;background:#fffdf9;
  .heading{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:14px}
  h2{font-size:22px}.heading p{color:#7b838a;font-size:10px}
  .cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:13px}
  @media(max-width:900px){.cards{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media(max-width:600px){padding:16px;.heading{align-items:flex-start;flex-direction:column}.cards{grid-template-columns:1fr}}
`;
const AttentionCard = styled.article<{ $tone:"wine"|"amber"|"navy" }>`
  --tone:${p=>p.$tone==="wine"?"#7d263b":p.$tone==="amber"?"#945d12":"#1a4f7a"};
  min-width:0;min-height:145px;padding:15px 15px 13px;border:1px solid #ebe6df;border-radius:8px;background:#fff;
  .row{display:flex;align-items:flex-start;gap:12px}
  .icon{width:42px;height:42px;display:grid;place-items:center;flex:none;border-radius:9px;background:color-mix(in srgb,var(--tone) 9%,white);color:var(--tone)}
  .icon svg{width:20px;height:20px;stroke-width:1.9}
  h3{margin-top:1px;color:#192c3c;font:18px/1.18 var(--font-serif)}
  .count{display:block;margin-top:5px;color:var(--tone);font-size:13px;font-weight:750}
  p{margin:5px 0 10px;color:#626e78;font-size:10px;line-height:1.5}
  a{display:inline-flex;align-items:center;gap:6px;color:var(--tone);font-size:10px;font-weight:750}
`;

export default function AdminOverviewRedesign({data,userName,loadError}:Props) {
  const router=useRouter();
  const projects=data?.projects||[];
  const locations=data?.active_locations?.length ? data.active_locations.slice(0,4).join(", ")+(data.active_locations.length>4?` +${data.active_locations.length-4}`:"") : "No active projects";
  const stockSummary=(data?.low_stock_preview||[]).map(item=>`${item.material_name} · ${item.location}`).join("; ");
  const asOf=data?.as_of?new Date(data.as_of).toLocaleString("en-NG",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Lagos"}):"";

  return <WorkspaceShell roleTitle="Super Admin" userName={userName} userSubtitle="Company overview"
    links={adminNavLinks} badgeLabel="Executive Command" headerTitle="Company Operations Overview"
    headerSubtitle="Verified project, workforce, approval, and stock information across your sites."
    actions={<div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
      <Link href="/admin/team-permissions"><Button variant="primary" size="sm">+ Invite Team Member</Button></Link>
      <Link href="/admin/client-approval-gate"><Button variant="outline" size="sm">Review {data?.pending_updates_count??"—"} Pending Updates</Button></Link>
      <Button type="button" variant="outline" size="sm" onClick={()=>router.refresh()}>Refresh</Button>
    </div>}>
    <Dashboard>
      {loadError&&<div className="error" role="alert">{loadError}</div>}
      {data&&<>
      <p style={{margin:0,color:"#697783",fontSize:11}}>As of {asOf}. Workforce figures include only the latest approved report for each active site today.</p>
      <KpiGrid>
        <Kpi href="/admin/projects" $tone="green"><div className="top"><span className="label">Active Sites Across Nigeria</span><span className="icon"><LuHardHat/></span></div><div><strong>{data.active_sites_count} {data.active_sites_count===1?"Site":"Sites"}</strong><span className="detail">{locations}</span></div></Kpi>
        <Kpi href="/admin/client-approval-gate" $tone="wine"><div className="top"><span className="label">Updates Awaiting Review or Sharing</span><span className="icon"><LuClipboardCheck/></span></div><div><strong>{data.pending_updates_count} {data.pending_updates_count===1?"Item":"Items"}</strong><span className="detail">Verify reports before client publication</span></div></Kpi>
        <Kpi href="/ops/site-diary" $tone="navy"><div className="top"><span className="label">Latest Verified Site Headcount Today</span><span className="icon"><LuUsers/></span></div><div><strong>{data.verified_workers_today} {data.verified_workers_today===1?"Worker":"Workers"}</strong><span className="detail">{data.unverified_reports_today} {data.unverified_reports_today===1?"report":"reports"} awaiting review today</span></div></Kpi>
        <Kpi href="/ops/inventory" $tone="amber"><div className="top"><span className="label">Material Low Stock Alerts</span><span className="icon"><LuPackage/></span></div><div><strong>{data.low_stock_count} {data.low_stock_count===1?"Alert":"Alerts"}</strong><span className="detail">{stockSummary || "No recorded balances below reorder level"}</span></div></Kpi>
      </KpiGrid>

      <ProjectsCard>
        <div className="section-head"><h2>Current Active Projects &amp; Client Access</h2><Link href="/admin/portfolio-cms"><Button variant="outline" size="sm">Public Website CMS <LuArrowUpRight/></Button></Link></div>
        <div className="table-scroll"><table><thead><tr><th>Project</th><th>Client Linked</th><th>Site Engineer</th><th>Phase</th><th>Client Portal</th><th>Action</th></tr></thead>
          <tbody>{projects.length ? projects.map((project)=><tr key={project.id}>
            <td><span className="project">{project.title}</span><span className="location">{project.location}</span></td>
            <td>{project.client_name || "Not linked"}</td>
            <td>{project.site_engineer_name || "Not assigned"}</td>
            <td><div className="phase"><div className="phase-name"><span>{project.current_phase || "Stage not set"}</span><span>{Number(project.completion_percentage)}%</span></div><div className="track" role="progressbar" aria-label={`${project.title} completion`} aria-valuenow={Number(project.completion_percentage)} aria-valuemin={0} aria-valuemax={100}><div className="fill" style={{width:`${Math.max(0,Math.min(100,Number(project.completion_percentage)))}%`}}/></div></div></td>
            <td><span className={`portal ${project.portal_active?"":"offline"}`}>{project.portal_active?"Active":"Not set"}</span></td>
            <td><Link className="curate" href="/admin/client-approval-gate"><Button variant="outline" size="sm">Curate Feed</Button></Link></td>
          </tr>):<tr><td colSpan={6} style={{padding:24,textAlign:"center",color:"#6d7781"}}>No active projects are available.</td></tr>}</tbody>
        </table></div>
      </ProjectsCard>

      <AttentionSection>
        <div className="heading"><h2>Executive Attention</h2><p>Items requiring review or a current operational record.</p></div>
        <div className="cards">
          <AttentionCard $tone="wine"><div className="row"><span className="icon"><LuClipboardCheck/></span><div><h3>Updates to Review</h3><span className="count">{data.pending_updates_count} pending {data.pending_updates_count===1?"update":"updates"}</span></div></div><p>Verify reports and choose what clients can see.</p><Link href="/admin/client-approval-gate">Review updates <LuArrowRight/></Link></AttentionCard>
          <AttentionCard $tone="amber"><div className="row"><span className="icon"><LuPackage/></span><div><h3>Inventory Alerts</h3><span className="count">{data.low_stock_count} low-stock {data.low_stock_count===1?"item":"items"}</span></div></div><p>{stockSummary || "No recorded project stock below reorder levels."}</p><Link href="/ops/inventory">Review inventory <LuArrowRight/></Link></AttentionCard>
          <AttentionCard $tone="navy"><div className="row"><span className="icon"><LuUsers/></span><div><h3>Verified Workforce</h3><span className="count">{data.verified_workers_today} from latest approved site reports</span></div></div><p>{data.unverified_reports_today} report(s) from today still await verification.</p><Link href="/ops/site-diary">Open site diary <LuArrowRight/></Link></AttentionCard>
          <AttentionCard $tone="wine"><div className="row"><span className="icon"><LuClipboardCheck/></span><div><h3>Critical Site Issues</h3><span className="count">{data.open_critical_issues} unresolved</span></div></div><p>High and critical issues remain open until assigned managers resolve them.</p><Link href="/ops/issues">Review issues <LuArrowRight/></Link></AttentionCard>
        </div>
      </AttentionSection>
      </>}
    </Dashboard>
  </WorkspaceShell>;
}
