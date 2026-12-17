# UrbanCode — Architecture · Construction · Development

> *"Designed with purpose. Built to endure."*  
> Integrated architecture, construction, and property development platform across Nigeria.

Built as a **Next.js application** with:
- **Styled-Components (v6)** with SSR hydration registry (`useServerInsertedHTML`)
- **UrbanCode Design Tokens**: Cream (`#F5F1E9`), Paper (`#FFFDF9`), Deep Navy (`#10263F`), and Wine (`#7D263B`)
- **App Router Thin Page Shells** delegating to modular **Feature Wrappers** (`src/libs/`)
- **Atomic UI Primitives** (`Logo`, `Button`, `Pill`, `Card`, `Avatar`)
- **21 Interactive Screens** spanning the Public Website, Client Experience Portal, Super Admin Command Center, and Team Operations Workspaces.

---

## 🚀 Getting Started

```bash
# Install dependencies (already installed)
npm install

# Start the Next.js development server
npm run dev

# Or run the production build
npm run build
npm run start
```

Then open [http://localhost:3000](http://localhost:3000) in your browser.

## Supabase backend foundation

Local SQL verification uses `supabase/local-test-bootstrap.sql` only in an isolated PostgreSQL database, followed by migrations in filename order. Never run the bootstrap against a Supabase project. The rollback-only `local-test-*.sql` checks cover permissions, retry safety, partial approvals, report reconciliation, store transfers, material issues, actual use, returns, purchase orders, partial deliveries, supplier invoices, partial payments, budget changes, site issues, milestone planning, the executive overview, and the daily project summary. These checks use PostgreSQL 17 with minimal Auth/Storage fixtures; they do not verify Supabase Auth email delivery, Storage service uploads, or browser offline behavior.

The backend foundation includes cookie-based Supabase authentication, project and daily-report tables, private site-photo storage, inventory and material-request workflows, multiple stores and transfers, material issue reconciliation, procurement orders and deliveries, supplier invoices and payments, budget decisions, site issues, client access, finance and artisan ledgers, messaging, and document revisions. Some workspace screens still use sample data; the app is not yet a complete production-connected system.

1. Create a Supabase project and copy `.env.example` to `.env.local`.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the Supabase project settings, then restart Next.js.
3. Verify the URL and publishable key against a table route such as `/rest/v1/organizations?select=id&limit=0`. Before migration, `PGRST205` (table not found) is expected; after migration, a successful empty response confirms the API is reachable. The `/rest/v1/` OpenAPI root requires a secret key and is not a valid publishable-key check.
4. Apply the versioned SQL migrations in `supabase/migrations/` in filename order to the project database. The local bootstrap and test files are not live migrations.
5. Create/invite users in Supabase Auth and assign each person an active `organization_memberships` row with the correct role. For the first Super Admin, after the Auth user exists, run `supabase/bootstrap-first-admin.sql` in the Supabase SQL Editor. This assigns the specified account to the UrbanCode organization; it does not set an Auth password. Never grant roles through user-editable metadata.

For a dashboard-sent Supabase Auth invitation during local development, keep the app running at `http://localhost:3000` on the same device that opens the email. In Supabase Authentication → URL Configuration, set the Site URL to `http://localhost:3000`. In Authentication → Emails → Invite user, use `supabase/invite-email-template.html` as the email body. Its link opens `/auth/accept-invite` without consuming the token; the invited person presses **Accept invitation** to verify, then sets a password. The root page also forwards older successful invite redirects to this page. An `otp_expired` redirect means the one-time link is unusable; issue a fresh invitation. Set the production Site URL and allowed redirect URLs before sending invitations outside local development. Supabase Auth invitations are separate from UrbanCode's project/team invitation tokens at `/invite`.

If an existing user needs a new password, open `/login` → **Forgot your password?**. The app sends a recovery email with a redirect to `/auth/reset-password`, where the user chooses the new password. Add `http://localhost:3000/auth/reset-password` to Supabase Authentication → URL Configuration → Redirect URLs for local testing, and add the deployed equivalent before production use. The user must complete the password entry personally.

Protected `/admin`, `/client`, and `/ops` routes require a valid Supabase session and an active role membership. The application uses the publishable key with Row Level Security; no service-role key belongs in browser-visible environment variables. `.env.local` is ignored by Git.

### Inventory API foundation
* `GET /api/projects/{projectId}?view=materials|inventory|movements|material_requests|material_issues` reads the assigned project's catalog, authoritative stock balances, immutable movement ledger, requests, or issued stock.
* `POST /api/projects/{projectId}` accepts `receipt`, `create_material`, `save_material_request`, `decide_material_request`, and `fulfill_material_request` actions. Each write is checked by a database RPC or Row Level Security.
* Material request lines track requested, approved, rejected, and fulfilled quantities independently, allowing partial decisions and partial fulfillment. Issuing approved stock requires a project store, assigned site engineer or manager, and work activity. `material_issue_event` records actual use or unused returns against that issue. The quantity still held on site is issued minus consumed minus returned. Store stock is debited on issue and credited only for a confirmed return; insufficient stock and excess use are rejected.
* `GET /api/stores` lists authorized stores, balances, materials, and recent transfers. `POST /api/stores` supports store creation, receipts, and transfer preparation, dispatch, and receipt confirmation. Transfer stock remains in transit until the destination confirms receipt. Project aggregate balances remain the sum of project stores; central stock is separate.
* Material request drafts use a stable `idempotencyKey`. The draft RPC requires `expectedUpdatedAt` for edits and reports stale writes as conflicts. The site diary stores request drafts and cached material names in IndexedDB, retries draft synchronization on reconnect, and requires an online action to submit for approval. Approving, receiving, and fulfilling require connectivity.
* Project documents use a private `project-documents` bucket. `GET /api/projects/{projectId}?view=documents` lists authorized metadata. `POST /api/projects/{projectId}` with `create_document` or `add_document_revision` creates a numbered revision; `PUT /api/projects/{projectId}?revisionId={id}` uploads its registered file, followed by `submit_document_revision` and `decide_document_revision` actions. `share_document_revision` explicitly publishes or unpublishes an approved revision for clients. `GET ...?view=document_file&revisionId={id}` returns a short-lived signed URL. Decisions and visibility changes are audited. An employee recording a client or consultant decision must attach a separately uploaded supporting document revision from the same project.
* The Super Admin team page reads `GET /api/team` and uses `POST /api/team` to issue or revoke invitations and change member roles, project assignments, or active status. An invitation link is shown once and contains a random token in its URL fragment; only its SHA-256 digest is stored. The recipient uses `/invite` and a verified matching Supabase Auth email to claim access through `POST /api/invitations/claim`. Links expire after seven days. The admin must deliver the copied link to the recipient; this version does not send invitation email automatically.
* The team workflow supports Procurement Officer and Accountant primary roles. A Super Admin can assign multiple procurement, accounting, storekeeping, and site-reporting responsibilities to an active employee on each project without changing the person's primary role. Responsibility changes require the previous set for conflict detection and are audited. The procurement workspace shows assigned projects and can create suppliers and purchase orders from approved material requests, set a Super Admin controlled project-manager approval limit, decide orders, and record partial supplier deliveries with private evidence uploads. Order approval records a finance commitment; only a confirmed delivery credits store stock.
* `GET /api/procurement?projectId=...` reads authorized suppliers, orders, approved requests, and stores. `POST /api/procurement` handles supplier creation, the approval limit, orders, decisions, and confirmed deliveries. `POST /api/procurement/evidence` accepts an authenticated PDF or image for a delivery before the delivery transaction. Every order and delivery uses an idempotency key; the database prevents excess quantities and self approval. The evidence bucket is private. Local SQL tests verify these database rules, but the upload and screens still need live Supabase verification.
* The accounting workspace uses `GET /api/accounting?projectId=...` and `POST /api/accounting` for supplier invoices, leadership decisions, partial payments, payment reversals, and unpaid invoice voiding. `POST /api/accounting/evidence` uploads a private invoice or payment PDF/photo; authenticated `GET` issues a short-lived signed read. An approved invoice posts one expense, while each confirmed payment posts a separate payment. Controlled reversals preserve the ledger and audit trail. A purchase order commitment, incurred expense, and actual payment are separate amounts. Generic finance reversals cannot bypass linked invoice or payment state. Local SQL tests verify these rules; live Auth, Storage, and browser behavior remain unverified until Supabase credentials work.
* `GET /api/budgets?projectId=...&page=...` returns the approved project finance summary and paged budget-change history. `POST /api/budgets` proposes or decides a budget change. The project's first budget is preserved as an immutable snapshot; later changes require a documented proposal and Super Admin decision. Project Managers can propose changes only for assigned projects. The finance page separates supplier commitments, incurred expenses, payments, unpaid approved invoices, and verified outstanding artisan wages. Its budget warning compares incurred expenses with the current approved budget; it does not add those different spending stages together. The rollback-only budget fixture verifies assignment, approval, retry, conflict, and arithmetic rules locally.
* `/ops/issues` tracks project-specific site problems with urgency, support needed, owner, status, photo evidence, controlled corrections, and a permanent event history. The daily diary's **Report an issue** action first saves its draft locally, then opens the online issue form and links a synchronized report when available. `GET/POST /api/issues` serve assigned staff; `POST /api/issues/evidence` uploads a private JPEG, PNG or WebP image and registers it after database verification; `GET` redirects authorized readers to a short-lived signed URL. Issue creation and changes use stable retry keys. Issue tracking itself requires internet; offline daily reporting remains available.
* `GET`, `POST`, and `PATCH /api/clients` manage private client records. `GET`, `POST`, and `PATCH /api/inquiries` track project opportunities through proposal and acceptance. Edits use `updated_at` conflict checks and database audit entries. New projects require a delivery type (`architecture_only`, `construction_only`, `design_and_build`, or `urban_code_development`) separate from the display category. Client projects reference a client record; UrbanCode-owned developments do not. Existing projects remain unclassified until reviewed.
* Clients read narrow project summaries and only verified reports explicitly shared by project leadership. `PATCH /api/daily-reports/{reportId}/review` with `{ "visible": true }` publishes a verified report after its photo decisions; `{ "visible": false }` withdraws it. The database denies direct client reads of internal project budgets, raw daily reports, workforce data, and other project members. The admin approval gate shows verified reports awaiting sharing.
* The site diary now stores report drafts and image blobs in IndexedDB and retries synchronization on reopening, reconnecting, and while the page is running. Stable report and photo IDs prevent duplicate retries. Server conflicts remain marked for review; official progress changes only after a synchronized report is approved.
* Report material entries are saved locally with the diary and synchronized using a separate material revision number. They remain provisional until approval. A line linked to an issue consumes stock already held by the engineer without a second store debit; an unlinked line consumes project stock directly. Approval rejects an unlinked line while that author still holds issued stock for the material. The issue list is cached for offline entry and refreshed online; server balances remain authoritative. These scenarios passed local SQL tests but still require live Supabase and browser verification.

---

## 🧭 Routes & Feature Inventory

### 1. Public Brand Website
* `/` — **Homepage**: Hero render, national credibility statistics, selected portfolio grid, studio footer.
* `/about` — **Studio Story**: Zaria foundation, nationwide operations, and 4 core values (*Integrity, Craft, Context, Endurance*).
* `/services` — **6 Integrated Disciplines**: Architecture, Construction, Development, Structural Eng, Renovations, QS.
* `/projects` — **Portfolio**: Filterable catalog (*All, Residential, Commercial, Healthcare, Renovation*).
* `/projects/[id]` — **Project Case Study Detail**: Climatic narrative, facts matrix, 3D renders, and drawings.
* `/process` — **How We Work**: 6-step project delivery roadmap from soil test to keys.
* `/request-a-quote` — **Intake Form**: 2-step quote request with scope, budget, and file dropzone.
* `/book-a-consultation` — **Appointment Scheduler**: Discovery video calls or in-person studio consultations.
* `/contact` — **Contact**: Zaria office details and direct WhatsApp chat link.

### 2. Authentication
* `/login` — **Supabase Sign In**: Verifies the account and active organization membership before routing to the role workspace. Requires the backend environment setup above.

### 3. Client Experience Portal (`/client/...`)
* `/client/dashboard` — **Project Overview**: Active build (*Hillview Residence*), 5-phase milestone roadmap, completion percentage (64%), verified updates.
* `/client/gallery` — **Verified Photos & Comments**: High-resolution site progress photos with **interactive direct photo commenting**.
* `/client/messages` — **Instant Messaging**: Real-time style WhatsApp/Slack messenger between Client and Admin/Lead Engineer with automated reply simulation.
* `/client/documents` — **Documents & RFIs**: Approved architectural and structural drawings, payment certificates, and RFI submission.

### 4. Super Admin (CEO) Command Center (`/admin/...`)
* `/admin/overview` — **Executive Dashboard**: Reads a Super Admin-only Supabase RPC for active sites, pending report/client updates, today's latest verified report headcount per project, low stock, critical issues, and live project progress. Unsynchronized or unverified reports do not increase the workforce total. The page shows an explicit load error if the RPC is unavailable.
* `/admin/projects` — **Project Registry and Timeline**: Leadership can plan and correct project milestones. A milestone can be marked complete only with an approved daily report from that project. Each change is audited and stale edits are rejected. Linked clients see the milestone timeline on `/client/dashboard`.
* `/admin/reports` — **Daily Project Summary**: Combines approved report activity and latest verified headcount for a selected Nigeria date with dated material issue/use/returns and net finance activity. Pending reports and current alerts are shown separately from verified work.
* `/admin/portfolio-cms` — **Public Portfolio CMS**: Add or update projects displayed on the public website (`urbancode.ng/projects`), write architectural stories, and toggle **"Feature on Homepage Hero Grid"**.
* `/admin/client-approval-gate` — **Client Visibility Filter**: Authorized reviewers decide photo visibility and approve, reject, or request corrections to submitted site reports. Report approval is blocked until each photo has a visibility decision.
* `/admin/team-permissions` — **Granular RBAC Matrix**: Add staff, configure granular capabilities or check *★ Grant All Permissions*, and generate magic invite onboarding links.
* `/admin/projects` — **Master Projects Registry**: Project progress list with one-click *Copy Client Link* buttons.

### 5. Team Operations Workspaces (`/ops/...`)
* `/ops/inventory` — **Storekeeper All-Materials Stock Ledger**: Loads assigned projects and server stock balances; receipts and consumption post to the protected inventory ledger. Waybill photo upload remains pending.
* `/ops/site-diary` — **Site Engineer Daily Diary**: Weather conditions, workforce headcount (*Masons, Carpenters, Fixers, Laborers*), daily work descriptions, slump test notes, photo dropzone.
* `/ops/drawings` — **Drawing Register**: Master sheet revision control (`Rev A`, `Rev B`, `Rev C`) across disciplines.
* `/ops/qs-valuations` — **Quantity Surveyor (QS)**: BOQ budget vs actual expenditures, material cost variance tracking, and payment claim certificates.

---

## 🎨 Design System

All design tokens are declared as CSS variables in [`src/styles/global.ts`](file:///c:/project/urbancode/src/styles/global.ts):
* `--uc-cream`: `#F5F1E9` (Warm architectural paper base)
* `--uc-paper`: `#FFFDF9` (Clean card surface)
* `--uc-navy`: `#10263F` (Structural authority)
* `--uc-navy-deep`: `#0B1D30` (Footer / Contrast surface)
* `--uc-wine`: `#7D263B` (Signature brand accent & active states)
* `--uc-ink`: `#182737` (Primary body text)
* `--uc-line`: `#D8D4CC` (Subtle architectural dividers)
* `--uc-green`: `#2C6B48` / `--uc-amber`: `#945D12` / `--uc-blue-badge`: `#1A4F7A` (Operational status pills)
