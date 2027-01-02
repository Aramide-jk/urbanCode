"use client";

import { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { WorkspaceShell } from "@/layouts";
import { Pill, Button, Card } from "@/components";
import type { IMaterialMovement } from "@/types";
import StoreOperations from "./StoreOperations";

type ProjectRow = { id: string; title: string; location: string };
type MaterialRow = { id: string; name: string; unit: string; reorder_level: number; active: boolean };
type BalanceRow = { material_id: string; quantity: number; updated_at: string | null; low_stock: boolean; material_catalog: MaterialRow };
type MovementRow = { id: string; material_id: string; movement_type: string; quantity: number; reference: string; created_at: string; material_catalog?: { name: string; unit: string } };
type WorkspaceInfo = { data?: { fullName?: string | null; memberships?: Array<{ role: string }> }; error?: { message?: string } };

const opsNavLinks = [
  { label: "Material Ledger & Stock", href: "/ops/inventory", icon: "📦" },
  { label: "Site Daily Diary", href: "/ops/site-diary", icon: "📝" },
  { label: "Architectural Drawings", href: "/ops/drawings", icon: "📐" },
  { label: "QS Valuations & BOQ", href: "/ops/qs-valuations", icon: "📊" },
];

const StockCardGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
  margin-bottom: 24px;

  .card {
    background: #fff;
    padding: 16px;
    border: 1px solid var(--uc-line);
    border-radius: var(--r-xs);

    span {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--uc-grey);
      display: block;
      margin-bottom: 4px;
    }

    strong {
      display: block;
      font-size: 22px;
      font-family: var(--font-mono);
      color: var(--uc-navy);

      &.low {
        color: var(--uc-danger);
      }
    }

    .sub {
      font-size: 9px;
      color: var(--uc-grey);
      margin-top: 4px;
      display: block;
    }
  }

  @media (max-width: 860px) {
    grid-template-columns: 1fr;
  }
`;

const MovementFields = styled.div`
  display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:16px;
  @media(max-width:600px){grid-template-columns:1fr}
`;

const TableScroll = styled.div`
  width:100%;overflow-x:auto;overscroll-behavior-x:contain;
  table{min-width:730px}
`;

export default function StorekeeperInventory() {
  const [stock, setStock] = useState<Array<{id:string;name:string;unit:string;quantityOnHand:number;lowStockThreshold:number;location:string;lastUpdated:string;isLowStock:boolean}>>([]);
  const [movements, setMovements] = useState<IMaterialMovement[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [projectId, setProjectId] = useState("");
  const [userName, setUserName] = useState("Workspace member");
  const [roleTitle, setRoleTitle] = useState("Storekeeper");
  const [canCreateStore, setCanCreateStore] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const retryKey = useRef<string | null>(null);

  const [type, setType] = useState<"in" | "out">("in");
  const [materialId, setMaterialId] = useState("");
  const [qty, setQty] = useState("");
  const [ref, setRef] = useState("");
  const [newMaterialName, setNewMaterialName] = useState("");
  const [newMaterialUnit, setNewMaterialUnit] = useState("");
  const [newMaterialReorder, setNewMaterialReorder] = useState("0");
  const [creatingMaterial, setCreatingMaterial] = useState(false);
  const project = projects.find((item) => item.id === projectId) ?? null;

  const loadProjectData = async (id: string) => {
    setIsLoading(true);
    setLoadError("");
    try {
      const [inventoryResponse, movementResponse] = await Promise.all([
        fetch(`/api/projects/${id}?view=inventory`, { cache: "no-store" }),
        fetch(`/api/projects/${id}?view=movements`, { cache: "no-store" }),
      ]);
      const inventoryResult = await inventoryResponse.json();
      const movementResult = await movementResponse.json();
      if (!inventoryResponse.ok) throw new Error(inventoryResult.error?.message || "Could not load this project's stock.");
      if (!movementResponse.ok) throw new Error(movementResult.error?.message || "Could not load the stock movement history.");
      const balances = (inventoryResult.data ?? []) as BalanceRow[];
      setStock(balances.map((row) => ({
        id: row.material_id, name: row.material_catalog.name, unit: row.material_catalog.unit,
        quantityOnHand: Number(row.quantity), lowStockThreshold: Number(row.material_catalog.reorder_level),
        location: project?.location || "Project store", lastUpdated: row.updated_at ? new Date(row.updated_at).toLocaleString("en-NG") : "No movement recorded",
        isLowStock: row.low_stock,
      })));
      const rows = (movementResult.data ?? []) as MovementRow[];
      setMovements(rows.map((row) => ({
        id: row.id, date: new Date(row.created_at).toLocaleString("en-NG"), materialName: row.material_catalog?.name ?? "Material",
        type: row.movement_type === "receipt" || row.movement_type === "adjustment_in" ? "in" : "out",
        quantity: Number(row.quantity), unit: row.material_catalog?.unit ?? "units", reference: row.reference || "—", loggedBy: "UrbanCode team",
      })));
      setMaterialId((current) => balances.some((row) => row.material_id === current) ? current : balances[0]?.material_id ?? "");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load inventory from the server.");
      setStock([]);
      setMovements([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [meResponse, projectsResponse] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }), fetch("/api/projects", { cache: "no-store" }),
        ]);
        const me = await meResponse.json() as WorkspaceInfo;
        const projectResult = await projectsResponse.json();
        if (!meResponse.ok) throw new Error(me.error?.message || "Sign in to load your inventory workspace.");
        if (!projectsResponse.ok) throw new Error(projectResult.error?.message || "Could not load assigned projects.");
        if (!active) return;
        const role = me.data?.memberships?.[0]?.role ?? "storekeeper";
        setCanCreateStore(role === "super_admin" || role === "project_manager");
        setUserName(me.data?.fullName || "Workspace member");
        setRoleTitle(role.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()));
        const assigned = (projectResult.data ?? []) as ProjectRow[];
        setProjects(assigned);
        setProjectId((current) => assigned.some((item) => item.id === current) ? current : assigned[0]?.id ?? "");
        setIsLoading(false);
        if (assigned.length === 0) setLoadError("No projects are assigned to your account yet. Ask an administrator to add you to a project.");
      } catch (error) {
        if (!active) return;
        setIsLoading(false);
        setLoadError(error instanceof Error ? error.message : "Could not connect to your workspace.");
        setProjects([]);
        setProjectId("");
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (projectId) void loadProjectData(projectId);
    else if (!isLoading && projects.length === 0) setStock([]);
    // Load only after the assigned project changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const handleRecordMovement = async () => {
    const parsedQty = parseFloat(qty);
    if (!projectId || !materialId || !Number.isFinite(parsedQty) || parsedQty <= 0) {
      setLoadError("Choose a project and material, then enter a positive quantity.");
      return;
    }
    if (!navigator.onLine) { setLoadError("Inventory changes need an internet connection. No stock has been changed."); return; }
    const requestBody = { action: type === "in" ? "receipt" : "consumption", idempotencyKey: retryKey.current ?? crypto.randomUUID(), materialId, quantity: parsedQty, reference: ref, notes: "" };
    retryKey.current = requestBody.idempotencyKey;
    setIsSaving(true);
    setLoadError("");
    try {
      const response = await fetch(`/api/projects/${projectId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(requestBody) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Inventory update was not accepted.");
      retryKey.current = null;
      setQty(""); setRef("");
      await loadProjectData(projectId);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "The inventory update failed. Retry with the same details to prevent duplicate movements.");
    } finally { setIsSaving(false); }
  };

  const handleCreateMaterial = async () => {
    const name = newMaterialName.trim();
    const unit = newMaterialUnit.trim();
    const reorderLevel = Number(newMaterialReorder);
    if (!projectId || !name || !unit || !Number.isFinite(reorderLevel) || reorderLevel < 0) {
      setLoadError("Enter a material name, unit, and valid reorder level.");
      return;
    }
    setCreatingMaterial(true);
    setLoadError("");
    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create_material", name, unit, reorderLevel }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Material could not be created.");
      setNewMaterialName("");
      setNewMaterialUnit("");
      setNewMaterialReorder("0");
      setMaterialId(result.data.id);
      await loadProjectData(projectId);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Material could not be created.");
    } finally { setCreatingMaterial(false); }
  };

  return (
    <WorkspaceShell
      roleTitle={roleTitle}
      userName={userName}
      userSubtitle={project ? `${project.title} · ${project.location}` : "No project selected"}
      links={opsNavLinks}
      badgeLabel="Store & Inventory"
      headerTitle="All-Materials Inventory Tracking"
      headerSubtitle={project ? `Project: ${project.title} · Authoritative balances from the UrbanCode inventory ledger.` : "Load an assigned project to view inventory."}
      actions={<select aria-label="Project" value={projectId} onChange={(event) => setProjectId(event.target.value)} disabled={!projects.length} style={{ maxWidth: 240, padding: "8px 10px", border: "1px solid var(--uc-line)", borderRadius: 5, background: "#fff" }}>{projects.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.location}</option>)}</select>}
    >
      {loadError && <p role="alert" style={{ padding: 12, marginBottom: 16, borderRadius: 6, background: "#fbebeb", color: "#8f2138", fontSize: 12 }}>{loadError}</p>}
      {isLoading && <p role="status" style={{ padding: 12, color: "var(--uc-grey)", fontSize: 12 }}>Loading authoritative inventory…</p>}
      {/* LIVE STOCK CARDS */}
      <StockCardGrid>
        {stock.map((s) => (
          <div key={s.id} className="card">
            <span>{s.name}</span>
            <strong className={s.isLowStock ? "low" : ""}>
              {s.quantityOnHand} {s.unit}
            </strong>
            <span className="sub">
              {s.isLowStock ? (
                <span style={{ color: "var(--uc-danger)", fontWeight: 700 }}>⚠️ Low Stock Reorder Warning</span>
              ) : (
                `Location: ${s.location}`
              )}
            </span>
          </div>
        ))}
      </StockCardGrid>

      <Card style={{ marginBottom: 24 }}>
        <h3 style={{ fontSize: 15, marginBottom: 6 }}>Add a material</h3>
        <p style={{ color: "var(--uc-grey)", fontSize: 12 }}>Create the material name and unit, then record its opening quantity as a stock receipt below.</p>
        <MovementFields>
          <label style={{ fontSize: 11, fontWeight: 700 }}>Material name<input value={newMaterialName} onChange={(event) => setNewMaterialName(event.target.value)} maxLength={120} placeholder="e.g. 10 mm reinforcement bar" style={{ display: "block", width: "100%", marginTop: 5, padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: 4 }} /></label>
          <label style={{ fontSize: 11, fontWeight: 700 }}>Unit<input value={newMaterialUnit} onChange={(event) => setNewMaterialUnit(event.target.value)} maxLength={24} placeholder="e.g. pieces, bags, m³" style={{ display: "block", width: "100%", marginTop: 5, padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: 4 }} /></label>
          <label style={{ fontSize: 11, fontWeight: 700 }}>Low stock alert level<input type="number" min="0" step="0.001" value={newMaterialReorder} onChange={(event) => setNewMaterialReorder(event.target.value)} style={{ display: "block", width: "100%", marginTop: 5, padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: 4 }} /></label>
        </MovementFields>
        <Button variant="primary" size="sm" style={{ marginTop: 14 }} onClick={handleCreateMaterial} disabled={creatingMaterial || isLoading || !projectId || !newMaterialName.trim() || !newMaterialUnit.trim()}>{creatingMaterial ? "Adding…" : "Add material name"}</Button>
      </Card>

      {/* RECORD MOVEMENT FORM */}
      <Card style={{ marginBottom: "24px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ fontSize: "15px" }}>Log Stock Movement (Delivery or Usage)</h3>
          <Pill tone="blue">Auto-Calculates Live Balance</Pill>
        </div>

        <MovementFields>
          <div>
            <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
              Movement Type
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as "in" | "out")}
              style={{ width: "100%", padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
            >
              <option value="in">📥 Stock In (Delivery Arrival with Waybill)</option>
              <option value="out">📤 Stock Out (Dispatched to Site / Casting)</option>
            </select>
          </div>

          <div>
            <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
              Select Material
            </label>
            <select
              value={materialId}
              onChange={(e) => setMaterialId(e.target.value)}
              style={{ width: "100%", padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
            >
              {stock.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.unit})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
              Quantity Moved
            </label>
            <input
              type="number"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder="e.g. 50"
              style={{ width: "100%", padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
            />
          </div>

          <div>
            <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
              Waybill No. or Site Task Purpose
            </label>
            <input
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              placeholder="e.g. Waybill #9021 or 'Casting 8 columns'"
              style={{ width: "100%", padding: "9px 12px", border: "1px solid var(--uc-line)", borderRadius: "4px", fontSize: "12px" }}
            />
          </div>

          <div style={{ gridColumn: "1 / -1" }}>
            <label style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--uc-navy)", fontWeight: 700, display: "block", marginBottom: "4px" }}>
              Attach Photo Proof (Waybill, Store Receipt, or Material Stack)
            </label>
            <div
              style={{
                border: "1px dashed var(--uc-line)",
                padding: "16px",
                textAlign: "center",
                fontSize: "11px",
                color: "var(--uc-grey)",
                background: "#fafafa",
                borderRadius: "4px",
                cursor: "pointer",
              }}
            >
              📷 Waybill photo upload will be available when inventory document storage is connected.
            </div>
          </div>
        </MovementFields>

        <div style={{ marginTop: "16px" }}>
          <Button variant="primary" size="sm" onClick={handleRecordMovement} disabled={isSaving || isLoading || !projectId || !materialId}>
            {isSaving ? "Saving…" : "Record Movement in Ledger"}
          </Button>
        </div>
      </Card>

      {/* INVENTORY MOVEMENT AUDIT TRAIL */}
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
          <h3 style={{ fontSize: "16px" }}>Material Movement Audit Trail</h3>
          <span style={{ fontSize: "10px", color: "var(--uc-grey)" }}>Live entries synced with CEO oversight</span>
        </div>

        <TableScroll><table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px" }}>
          <thead>
            <tr style={{ background: "#fafafa" }}>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Date</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Material</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Type</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Quantity</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Reference / Purpose</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Logged By</th>
              <th style={{ padding: "10px", textAlign: "left", fontSize: "9px", textTransform: "uppercase", color: "var(--uc-grey)" }}>Proof</th>
            </tr>
          </thead>
          <tbody>
            {movements.map((m) => (
              <tr key={m.id} style={{ borderBottom: "1px solid var(--uc-line)" }}>
                <td style={{ padding: "10px" }}>{m.date}</td>
                <td>
                  <strong>{m.materialName}</strong>
                </td>
                <td>
                  <Pill tone={m.type === "in" ? "green" : "amber"}>
                    {m.type === "in" ? "📥 Stock In" : "📤 Stock Out"}
                  </Pill>
                </td>
                <td style={{ fontWeight: 700, fontFamily: "var(--font-mono)" }}>
                  {m.type === "in" ? "+" : "-"}
                  {m.quantity} {m.unit}
                </td>
                <td>{m.reference}</td>
                <td>{m.loggedBy}</td>
                <td>
                  <span style={{ color: "var(--uc-grey)" }}>—</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table></TableScroll>
      </Card>
      {projectId && <StoreOperations projectId={projectId} canCreateStore={canCreateStore} />}
    </WorkspaceShell>
  );
}
