# UrbanCode — Interactive Monolithic Experience & Operations Mockup

Welcome to the **UrbanCode** unified application prototype.

This mockup represents the entire **single-app Next.js monolithic architecture** designed for deployment to **Vercel** with a free Node.js / PostgreSQL / Realtime backend.

---

## 🚀 How to Open and Review

Simply open the file in any modern web browser:
```
c:\project\urbancode\mockup\urbancode-page-mockups.html
```

Use the top **Review Bar** to switch between screens. The simulated browser URL address bar (`https://urbancode.ng/...`) updates dynamically with every screen.

---

## 📑 Screen & Workflow Inventory (21 Screens Across 4 Groups)

### 1. Public Brand Website (`urbancode.ng/`)
* **Home**: Hero with high-resolution render, key credibility statistics (*2015 established, 36 states covered, 6 core disciplines*), selected portfolio grid, and studio footer.
* **About**: Studio story, Zaria roots, national delivery capability, and core values (*Integrity, Craft, Context, Endurance*).
* **Services**: The 6 core integrated disciplines (*Architecture, Construction, Property Development, Structural/Civil, Interiors, QS & Cost Management*).
* **Portfolio**: Comprehensive project catalog filterable by project typology (*Residential, Commercial, Institutional, Completed, Under Construction*).
* **Project Detail**: Deep dive on Hillview Residence (*Kaduna*) with climate-responsive design breakdown, technical metrics, and multi-angle renders.
* **Process**: 6-step project delivery roadmap (*Discover, Design, BOQ, Build, Client Portal Sync, Quality Handover*).
* **Request a Quote**: 2-step client intake form with scope, budget, timeline, and document/brief upload dropzone.
* **Consultation Booking**: Appointment scheduler for Discovery Video Calls or In-Studio consultations.
* **Contact**: Zaria studio office, direct phone, email, and one-click direct WhatsApp chat link.

---

### 2. Client Experience Portal (`urbancode.ng/client/...`)
* **Client Overview (`/client/dashboard`)**:
  * Active project overview (*Hillview Residence, Kaduna*).
  * Current stage indicator (*First Floor Slab - Week 14 of 42, 64% complete*).
  * Interactive 5-phase milestone roadmap (*Substructure, Ground Floor, First Floor Slab, Roof Structure, Finishes*).
  * Stream of recent updates verified and approved by the Super Admin.
* **Site Photos & Comments (`/client/gallery`)**:
  * High-resolution photo gallery of approved site progress.
  * **Interactive photo comments**: Client can inspect any photo, read replies from the Project Architect/Site Engineer, and type new feedback directly attached to that specific photo.
* **Instant Chat with Admin (`/client/messages`)**:
  * Real-time style messaging thread between the Client and the UrbanCode team (*CEO & Project Lead*).
  * Message bubbles, timestamps, status badges, and an **interactive chat input** where pressing Enter or clicking "Send" immediately appends a message with an automated response from the team.
* **Documents & RFIs (`/client/documents`)**:
  * Approved architectural and structural drawing sheets (COREN-stamped).
  * Interim payment valuation certificates.
  * Formal Information Request (RFI) submission button.

---

### 3. Super Admin / CEO Command Center (`urbancode.ng/admin/...`)
* **Executive Overview (`/admin/overview`)**:
  * Cross-country KPI cards (*6 active sites, 5 pending client approvals, 42 site workers active today, 2 low stock alerts*).
  * Active projects registry table with client portal access statuses.
* **Public Portfolio CMS (`/admin/portfolio-cms`)**:
  * **Manage What Appears on the Public Website**: The CEO/Admin can add new showcase projects or edit existing ones displayed on `urbancode.ng/projects` and the homepage.
  * Update project title, typology category (*Residential, Commercial, Estates, Renovations, Interiors*), location, year, services delivered, and architectural narrative.
  * Upload 3D renders, hero photos, and plans.
  * Toggles: **"Publish to Public Portfolio"** and **"★ Feature in Homepage Hero Grid"**.
  * Table of live published projects with quick "Edit", "Preview on Public Site", and status indicators.
* **Client Approval Gate (`/admin/client-approval-gate`)**:
  * **The Curation Filter**: Raw uploads from Site Engineers and Storekeepers arrive here first.
  * CEO reviews details and clicks **"Approve for Client"** to publish to the client portal, or **"Keep Internal"** to keep raw logs/discussions private.
* **Team Directory & Permissions Matrix (`/admin/team-permissions`)**:
  * Employee creation form with role assignment (*Site Engineer, Storekeeper, QS, Architect, Structural Engineer*).
  * Granular capability checkboxes (*Upload site logs, Manage material inventory, Revise drawings, View BOQ/costs, Client approval gate, Client chat*).
  * **"Grant All Permissions"** master checkbox for executives or multi-role staff.
  * **Magic Invite Link Generator**: Generates unique onboarding links for new staff.
* **Projects Registry (`/admin/projects`)**:
  * Master project list with client linkage and one-click "Copy Client Portal Invite Link" buttons.

---

### 4. Role-Based Team Workspaces (`urbancode.ng/ops/...`)
* **Storekeeper Inventory (`/ops/inventory`)**:
  * Dynamic all-materials catalog (*Cement bags, Sharp sand trips, Granite trips, Rebar lengths, Marine plywood, Diesel fuel, etc.*).
  * KPI summary with **Low Stock Warnings** (e.g. Granite alert).
  * **Interactive Stock Movement Form**: Log *Stock In (Delivery with Waybill proof)* or *Stock Out (Dispatched to site)*.
  * Auto-calculating audit ledger with photo waybill previews.
* **Site Engineer Daily Log (`/ops/site-diary`)**:
  * Daily site diary logging date, weather conditions (31°C Sunny), and workforce headcount (*6 Masons, 4 Carpenters, 3 Steel Fixers, 8 Laborers*).
  * Task completion descriptions, slump test notes, delay logs, and multi-photo upload dropzone.
* **Architect Drawings Register (`/ops/drawings`)**:
  * Revision control register (`Rev A`, `Rev B`, `Rev C`) across Architectural, Structural, and MEP sheets.
  * Approval status flags and PDF sheet downloads.
* **Quantity Surveyor (QS) Valuations (`/ops/qs-valuations`)**:
  * Financial overview (*Contract sum, Certified to date, Material variance within contingency, Retention fund*).
  * Element-by-element cost summary table (*Substructure, Frame, Roof*).

---

## 🎨 Design System Tokens

* **Cream / Off-White**: `#F5F1E9`
* **Paper Surface**: `#FFFDF9`
* **Deep Navy**: `#10263F`
* **Burgundy / Wine**: `#7D263B`
* **Deep Slate / Ink**: `#182737`
* **Border Line**: `#D8D4CC`
* **Typography**: Georgia (Editorial/Serif) for headings; Sans-serif for data tables and UI.
