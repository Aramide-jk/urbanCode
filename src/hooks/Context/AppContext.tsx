"use client";

import React, { createContext, useContext, useState, useEffect, type ReactNode, type Dispatch, type SetStateAction } from "react";
import { MOCK_APPROVAL_UPDATES, MOCK_INVENTORY_ITEMS, MOCK_PROJECTS, MOCK_STAFF } from "@/constants/mockData";
import type { IApprovalUpdate, IMaterialStock, IProject, IStaffMember } from "@/types";

interface IAppContext {
  projects: IProject[];
  staff: IStaffMember[];
  approvals: IApprovalUpdate[];
  inventory: IMaterialStock[];
  setApprovals: Dispatch<SetStateAction<IApprovalUpdate[]>>;
  setInventory: Dispatch<SetStateAction<IMaterialStock[]>>;
  addProject: (newProj: Partial<IProject>) => IProject;
  addStaff: (newStaff: Partial<IStaffMember>) => IStaffMember;
  copyLink: (url: string, label?: string) => Promise<boolean>;
  getInviteUrl: (token: string) => string;
  copiedUrl: string | null;
}

const AppContext = createContext<IAppContext | null>(null);

export function AppContextProvider({ children }: { children: ReactNode }) {
  const [projects, setProjects] = useState<IProject[]>(MOCK_PROJECTS);
  const [staff, setStaff] = useState<IStaffMember[]>(MOCK_STAFF);
  const [approvals, setApprovals] = useState<IApprovalUpdate[]>(MOCK_APPROVAL_UPDATES);
  const [inventory, setInventory] = useState<IMaterialStock[]>(MOCK_INVENTORY_ITEMS);
  const [hydrated, setHydrated] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  // Load from localStorage on mount if available
  useEffect(() => {
    try {
      const storedProjects = localStorage.getItem("urbancode_projects");
      if (storedProjects) setProjects(JSON.parse(storedProjects));

      const storedStaff = localStorage.getItem("urbancode_staff");
      if (storedStaff) setStaff(JSON.parse(storedStaff));

      const storedApprovals = localStorage.getItem("urbancode_approval_updates");
      if (storedApprovals) setApprovals(JSON.parse(storedApprovals));

      const storedInventory = localStorage.getItem("urbancode_inventory");
      if (storedInventory) setInventory(JSON.parse(storedInventory));
    } catch {
      // ignore
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem("urbancode_approval_updates", JSON.stringify(approvals)); } catch {}
  }, [approvals, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem("urbancode_inventory", JSON.stringify(inventory)); } catch {}
  }, [inventory, hydrated]);

  const addProject = (data: Partial<IProject>): IProject => {
    const id = "proj-" + Date.now();
    const token = "cl-" + Math.random().toString(36).substring(2, 8);
    const slug = (data.title || "new-project").toLowerCase().replace(/[^a-z0-9]+/g, "-");

    const createdProject: IProject = {
      id,
      slug,
      title: data.title || "Untitled Project",
      category: data.category || "Residential",
      location: data.location || "Nigeria",
      year: data.year || new Date().getFullYear().toString(),
      status: data.status || "in_construction",
      statusLabel: data.statusLabel || "Setting Out & Substructure",
      grossFloorArea: data.grossFloorArea || "650 m²",
      timeline: data.timeline || "12 Months",
      servicesDelivered: data.servicesDelivered || "Architecture + Construction",
      description: data.description || "Turnkey integrated construction project.",
      heroImage: data.heroImage || "/urbancode-assets/residence.png",
      galleryImages: data.galleryImages || ["/urbancode-assets/residence.png"],
      isFeaturedOnHome: data.isFeaturedOnHome ?? false,
      isPublishedPublic: data.isPublishedPublic ?? true,
      clientName: data.clientName || "Private Client",
      clientEmail: data.clientEmail || "",
      clientPhone: data.clientPhone || "",
      clientPortalToken: token,
      assignedTeam: data.assignedTeam || ["Arc. Amina Yusuf (CEO)"],
      currentPhase: data.currentPhase || "Substructure Foundation",
      completionPercentage: data.completionPercentage ?? 5,
    };

    setProjects((prev) => {
      const updated = [createdProject, ...prev];
      try {
        localStorage.setItem("urbancode_projects", JSON.stringify(updated));
      } catch {}
      return updated;
    });

    return createdProject;
  };

  const addStaff = (data: Partial<IStaffMember>): IStaffMember => {
    const id = "staff-" + Date.now();
    const createdStaff: IStaffMember = {
      id,
      name: data.name || "New Staff Member",
      email: data.email || "staff@urbancode.ng",
      phone: data.phone || "0800 000 0000",
      role: data.role || "site_engineer",
      roleTitle: data.roleTitle || "Site Manager",
      assignedProjects: data.assignedProjects || ["All Projects"],
      permissions: data.permissions || ["site_logs.upload", "inventory.manage"],
      status: "invited",
    };

    setStaff((prev) => {
      const updated = [...prev, createdStaff];
      try {
        localStorage.setItem("urbancode_staff", JSON.stringify(updated));
      } catch {}
      return updated;
    });

    return createdStaff;
  };

  const getInviteUrl = (token: string): string => {
    if (typeof window !== "undefined" && window.location?.origin) {
      return `${window.location.origin}/invite/${token}`;
    }
    return `https://urbancode.ng/invite/${token}`;
  };

  const copyLink = async (url: string, label: string = "Link"): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 3500);
      return true;
    } catch {
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 3500);
      return false;
    }
  };

  return (
    <AppContext.Provider
      value={{
        projects,
        staff,
        approvals,
        inventory,
        setApprovals,
        setInventory,
        addProject,
        addStaff,
        copyLink,
        getInviteUrl,
        copiedUrl,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppContextProvider");
  }
  return context;
}
