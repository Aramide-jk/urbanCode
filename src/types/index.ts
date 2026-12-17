export type UserRole =
  | "client"
  | "admin"
  | "site_engineer"
  | "storekeeper"
  | "architect"
  | "structural_engineer"
  | "qs";

export type ProjectStatus = "concept" | "in_construction" | "completed" | "on_hold";

export type ProjectCategory =
  | "Residential"
  | "Commercial"
  | "Healthcare"
  | "Estate"
  | "Renovation"
  | "Interiors";

export interface IProject {
  id: string;
  slug: string;
  title: string;
  category: ProjectCategory;
  location: string;
  year: string;
  status: ProjectStatus;
  statusLabel: string;
  grossFloorArea?: string;
  timeline?: string;
  servicesDelivered: string;
  description: string;
  quote?: string;
  heroImage: string;
  galleryImages: string[];
  isFeaturedOnHome: boolean;
  isPublishedPublic: boolean;
  clientName?: string;
  clientId?: string;
  clientEmail?: string;
  clientPhone?: string;
  assignedTeam?: string[];
  clientPortalToken?: string;
  budget?: string;
  contractRef?: string;
  siteEngineerName?: string;
  currentPhase?: string;
  completionPercentage?: number;
}

export interface IMilestone {
  id: string;
  title: string;
  description: string;
  status: "done" | "in_progress" | "upcoming";
  stageTag: string;
}

export interface ISitePhoto {
  id: string;
  projectId: string;
  title: string;
  description: string;
  imageUrl: string;
  date: string;
  uploadedBy: string;
  role: string;
  isApprovedForClient: boolean;
  qcStatus: "Passed QC" | "Pending Review" | "Internal Log";
  comments: IPhotoComment[];
}

export interface IPhotoComment {
  id: string;
  author: string;
  role: string;
  text: string;
  createdAt: string;
  isClient: boolean;
}

export interface IChatMessage {
  id: string;
  projectId: string;
  senderName: string;
  senderRole: string;
  isClient: boolean;
  text: string;
  timestamp: string;
  attachmentUrl?: string;
}

export interface IMaterialStock {
  id: string;
  name: string;
  unit: string;
  quantityOnHand: number;
  lowStockThreshold: number;
  location: string;
  lastUpdated: string;
  isLowStock?: boolean;
}

export interface IApprovalUpdate {
  id: string;
  projectName: string;
  uploadedBy: string;
  role: string;
  title: string;
  description: string;
  imageUrl: string;
  status: "pending" | "approved" | "internal_only";
}

export interface IMaterialMovement {
  id: string;
  date: string;
  materialName: string;
  type: "in" | "out";
  quantity: number;
  unit: string;
  reference: string;
  loggedBy: string;
  photoUrl?: string;
}

export interface IStaffMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  roleTitle: string;
  assignedProjects: string[];
  permissions: string[];
  status: "active" | "invited";
  avatarUrl?: string;
}

export interface IDocumentRecord {
  id: string;
  title: string;
  discipline: "Architecture" | "Structural" | "Services (MEP)" | "Quantity Surveying";
  sheetNumber?: string;
  revision: string;
  releaseDate: string;
  status: "Approved for Construction" | "COREN Stamped" | "Certified" | "Under Review";
  downloadUrl: string;
}
