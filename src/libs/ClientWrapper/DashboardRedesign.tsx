"use client";

import Link from "next/link";
import styled from "styled-components";
import { FiArrowRight, FiMessageCircle, FiUsers } from "react-icons/fi";
import ClientWorkspaceShell from "@/layouts/ClientWorkspaceShell";
import { MOCK_MILESTONES, MOCK_PROJECTS, MOCK_SITE_PHOTOS } from "@/constants/mockData";

const Page = styled.div`
  display: grid; gap: 22px;
  .eyebrow { color: #6d7781; font-size: 10px; letter-spacing: .15em; font-weight: 750; text-transform: uppercase; }
`;
const Hero = styled.section<{ $image: string }>`
  min-height: 230px; position: relative; overflow: hidden; border-radius: 10px; isolation: isolate;
  display: flex; align-items: flex-end; padding: 30px 34px; color: white; background: #243342 url(${p => p.$image}) center 48% / cover;
  &:before { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg,rgba(10,25,39,.84),rgba(10,25,39,.48) 45%,rgba(10,25,39,.08)); }
  .copy { max-width: 650px; }.eyebrow { color: #f1dce0; }
  h2 { margin: 8px 0 3px; color: white; font-size: clamp(28px,3vw,40px); line-height: 1.13; }
  p { color: rgba(255,255,255,.86); font-size: 14px; }.meta { margin-top: 14px; font-size: 12px; color: rgba(255,255,255,.78); }
  .demo { position: absolute; right: 14px; top: 14px; padding: 6px 9px; border-radius: 4px; background: rgba(16,38,63,.83); font-size: 9px; letter-spacing: .1em; text-transform: uppercase; }
  @media(max-width:600px) { min-height: 205px; padding: 22px 18px; }
`;
const Overview = styled.section`
  padding: 18px 22px 20px; border: 1px solid #e6e1d9; border-radius: 10px; background: #fffdf9;
  .heading { margin-bottom: 15px; }.grid { display: grid; grid-template-columns: 1.05fr 1.15fr 1fr 1fr; }
  .item { min-width: 0; padding: 8px 20px; border-right: 1px solid #e5e0d8; }.item:first-child { padding-left: 2px; }.item:last-child { border: 0; }
  .label { display: block; margin-bottom: 9px; color: #727b83; font-size: 9px; letter-spacing: .14em; font-weight: 750; text-transform: uppercase; }
  strong { display: block; color: #10263f; font: 22px/1.2 var(--font-serif); }.sub { display: block; margin-top: 6px; color: #737a81; font-size: 11px; }
  @media(max-width:900px) { .grid { grid-template-columns: repeat(2,1fr); }.item:nth-child(2) { border-right: 0; }.item:nth-child(n+3) { border-top: 1px solid #e5e0d8; margin-top: 8px; padding-top: 16px; } }
  @media(max-width:520px) { padding: 16px; .grid { grid-template-columns: 1fr; }.item,.item:first-child,.item:last-child { padding: 12px 0; border-right: 0; border-top: 1px solid #e5e0d8; margin: 0; }.item:first-child { border-top: 0; }.item:nth-child(2) { border-top: 1px solid #e5e0d8; } }
`;
const Ring = styled.div<{ $value: number }>`
  width: 82px; height: 82px; flex: none; border-radius: 50%; display: grid; place-items: center;
  background: conic-gradient(#7d263b ${p => p.$value}%,#e8e2da 0); position: relative;
  &:before { content: ""; position: absolute; inset: 7px; border-radius: 50%; background: #fffdf9; }
  strong { position: relative; font: 700 19px var(--font-serif); }
`;
const SectionHeading = styled.div`
  display: flex; justify-content: space-between; align-items: end; gap: 12px;
  h2 { font-size: 23px; } a { display: inline-flex; align-items: center; gap: 7px; color: #7d263b; font-size: 10px; font-weight: 750; letter-spacing: .08em; text-transform: uppercase; }
`;
const Timeline = styled.div`
  .track { display: grid; grid-template-columns: repeat(5,minmax(0,1fr)); position: relative; margin-top: 18px; }
  .track:before,.track:after { content: ""; position: absolute; top: 11px; left: 10%; height: 2px; }
  .track:before { right: 10%; background: #d9d5cf; }.track:after { width: 40%; background: #2c6b48; }
  .stage { position: relative; z-index: 1; text-align: center; padding: 0 7px; }
  .dot { width: 24px; height: 24px; border: 2px solid #c9c7c1; border-radius: 50%; background: #fffdf9; margin: 0 auto 9px; display: grid; place-items: center; color: white; font-size: 11px; }
  .done .dot { background: #2c6b48; border-color: #2c6b48; }.current .dot { background: #7d263b; border-color: #7d263b; box-shadow: 0 0 0 5px #f1e2e5; }
  .stage strong { display: block; color: #182737; font: 16px/1.2 var(--font-serif); }.stage small { display: block; margin-top: 6px; color: #6d7781; font-size: 9px; letter-spacing: .1em; text-transform: uppercase; }
  .done small { color: #2c6b48; }.current small { color: #7d263b; font-weight: 700; }
  details { margin: 8px auto 0; max-width: 180px; text-align: left; color: #6d7781; font-size: 11px; } summary { cursor: pointer; text-align: center; list-style: none; } summary::-webkit-details-marker { display: none; }
  details p { padding: 6px 4px; line-height: 1.5; text-align: center; }
  @media(max-width:650px) { .track { display: block; margin: 10px 0 0; padding-left: 4px; }.track:before { left: 11px; right: auto; top: 8px; bottom: 8px; width: 2px; height: auto; }.track:after { left: 11px; top: 8px; width: 2px; height: 38%; }.stage { display: grid; grid-template-columns: 24px 1fr; column-gap: 13px; text-align: left; padding: 9px 0; }.dot { grid-row: span 2; margin: 0; }.stage strong { align-self: end; }.stage small { margin-top: 3px; }.stage details { grid-column: 2; margin: 4px 0 0; }.stage summary,.stage details p { text-align: left; } }
`;
const Feed = styled.div`
  display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 14px;
  .card { min-width: 0; overflow: hidden; border: 1px solid #e6e1d9; border-radius: 8px; background: #fffdf9; }
  .photo { height: 170px; position: relative; background: #e6e2db center/cover; }
  .badge,.demo { position: absolute; top: 10px; border-radius: 20px; padding: 5px 9px; font-size: 9px; font-weight: 750; letter-spacing: .06em; text-transform: uppercase; }
  .badge { left: 10px; background: #e5f1e9; color: #2c6b48; }.demo { right: 9px; border-radius: 3px; background: rgba(16,38,63,.83); color: white; font-size: 8px; }
  .body { padding: 12px 14px 10px; }.body h3 { font-size: 16px; line-height: 1.25; }.body p { height: 36px; overflow: hidden; margin-top: 5px; color: #6d7781; font-size: 11px; line-height: 1.55; }
  .foot { display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #eeeae3; margin-top: 10px; padding-top: 9px; color: #7d263b; font-size: 10px; font-weight: 650; }
  @media(max-width:850px) { grid-template-columns: repeat(2,minmax(0,1fr)); } @media(max-width:560px) { grid-template-columns: 1fr; .photo { height: 190px; } }
`;

export default function ClientDashboardRedesign() {
  const project = MOCK_PROJECTS[0];
  const updates = MOCK_SITE_PHOTOS.filter(photo => photo.projectId === project.id && photo.isApprovedForClient).slice(0,3);
  const current = MOCK_MILESTONES.findIndex(milestone => milestone.status === "in_progress");
  const currentTitle = project.currentPhase?.split(" (")[0] || project.statusLabel;
  const next = MOCK_MILESTONES.slice(current + 1).find(milestone => milestone.status === "upcoming");
  const nextTitle = next?.title.replace(" & Covering", "") || "Not set";
  const completion = project.completionPercentage ?? 0;
  const firstName = project.clientName?.split(/\s+/).find(name => !["Alhaji", "Dr.", "Mr.", "Mrs.", "Ms."].includes(name)) || "there";

  return <ClientWorkspaceShell title={`Welcome, ${firstName}.`} subtitle="Your project, progress, and approvals — all in one place."
    actions={<><Link href="/client/messages" className="primary"><FiMessageCircle/> Message project team</Link><Link href="/client/documents" className="secondary"><FiUsers/> Request information</Link></>}>
    <Page>
      <Hero $image={project.heroImage} aria-label="Project concept image"><span className="demo">Concept image · demo project</span><div className="copy"><span className="eyebrow">Client project</span><h2>{project.title}, {project.location.split(",")[0]}</h2><p>5-Bedroom Luxury Courtyard Residence</p><div className="meta">Contract ref: {project.contractRef || "Not provided"}</div></div></Hero>
      <Overview aria-label="Project overview"><div className="eyebrow heading">Project overview</div><div className="grid">
        <div className="item"><span className="label">Current stage</span><strong>{currentTitle}</strong><span className="sub">{project.statusLabel}</span></div>
        <div className="item" style={{display:"flex",alignItems:"center",gap:15}}><Ring $value={completion}><strong>{completion}%</strong></Ring><div><span className="label">Overall completion</span><strong style={{font:"600 13px var(--font-sans)",color:"#6d7781"}}>Verified progress</strong><span className="sub">Based on approved reports</span></div></div>
        <div className="item"><span className="label">Schedule status</span><strong style={{font:"600 15px var(--font-sans)"}}>Not provided</strong><span className="sub">Schedule data will appear here</span></div>
        <div className="item"><span className="label">Next milestone</span><strong>{nextTitle}</strong><span className="sub">Target date not provided</span></div>
      </div></Overview>
      <section><SectionHeading><div><span className="eyebrow">Project roadmap</span><h2>Project timeline</h2></div></SectionHeading><Timeline><div className="track">{MOCK_MILESTONES.map((milestone,index)=><div key={milestone.id} className={`stage ${milestone.status === "done" ? "done" : index === current ? "current" : ""}`}><span className="dot" aria-hidden="true">{milestone.status === "done" ? "✓" : index === current ? "•" : ""}</span><strong>{milestone.title}</strong><small>{milestone.status === "done" ? "Completed" : index === current ? "Current stage" : "Upcoming"}</small><details><summary>Stage details</summary><p>{milestone.description}</p></details></div>)}</div></Timeline></section>
      <section><SectionHeading><div><span className="eyebrow">Approved project updates</span><h2>Latest site progress</h2></div><Link href="/client/gallery">View photo stream <FiArrowRight/></Link></SectionHeading><p style={{margin:"8px 0 13px",color:"#6d7781",fontSize:11}}>Sample project content for preview. Replace demo images and activity details with verified site records.</p>
        <Feed>{updates.map(item=><article className="card" key={item.id}><Link href={`/client/gallery?photo=${encodeURIComponent(item.id)}`} aria-label={`View ${item.title} and comments`}><div className="photo" style={{backgroundImage:`url("${item.imageUrl}")`}}><span className="badge">Approved update</span><span className="demo">Demo image</span></div><div className="body"><h3>{item.title}</h3><p>{item.description}</p><div className="foot"><span><FiMessageCircle style={{verticalAlign:"middle",marginRight:5}}/>{item.comments.length} {item.comments.length === 1 ? "comment" : "comments"}</span><FiArrowRight/></div></div></Link></article>)}</Feed>
      </section>
    </Page>
  </ClientWorkspaceShell>;
}
