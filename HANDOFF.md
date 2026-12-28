# Hakum Auto Care — Complete Engineering, Operations & Client Handoff

> **28 Dec, late (decisions applied):** B-003 (Owner and assistant owners hear money and exceptions only), B-004 (booking reminders fall back to one text when the app reaches no one), B-002 (team login message), B-001 dropped, D-045 and D-051 decided (see BACKLOG and DEFECTS). Live after the next deploy; nothing was texted, nothing in the database changed. Backlog 5 of 5 done; open items are all yours (keys, dashboards, phones, the two landing-page findings). Gate results: docs/system/TESTING.md, last section.

> **28 Dec night (standing yes for backend changes):** B-005 applied (six tables published for live updates; listeners back on POS, Owner floor board, forms board, My tasks, planner; live channel probe OK). D-089: the 12 migrations since 18 Dec recorded in the database history (`scripts/qa/record-migration-history.mjs`). D-046/D-052 closed (only NIK3577 left, by rule). Advisor ERROR on `booking_contacts` reviewed, kept (D-117).

> **28 Dec evening:** live paid visit + void on the owner's car passed (sale voided, stamp back, nothing left on the books; the "done" text and the AI counter voice proven). Fixed and live on hakumauto-d46x7jw52: D-114 (a late load replaced the chosen period on the Attendance register and Daily Sheet history) and D-115 (two quick queue taps texted out of order). New diagram: docs/architecture/car-visit.lifecycle.html. See docs/system/NOTIFICATIONS.md run 6.

> **Day-to-day work starts in [`docs/system/WORKFLOW.md`](docs/system/WORKFLOW.md)** (inbox → defects / backlog → test-first fix → gates → docs → `npm run next`). This handoff is background; where they differ, `docs/system/` is current.

**Notifications and counter voice — 28 December 2026:** every status checked live on the owner's car (texts, staff bells per role, RBAC, the POS voice), with D-109 to D-113 fixed: [docs/system/NOTIFICATIONS.md](docs/system/NOTIFICATIONS.md).

**Whole-system review — 28 December 2026:** every page, role, link and flow cross-checked against the router, the permission rules and the live walks, with what is fixed, proven and still open: [docs/system/SYSTEM-REVIEW-2026-12-28.md](docs/system/SYSTEM-REVIEW-2026-12-28.md). Three database changes wait for the owner (sale void, assistant owner parity, change audit), then a deploy.

**Current UAT checkpoint — 19 December 2026:** Source review started at `main` / `b5d260e1` and includes the local floor/POS fixes documented in the [production floor checklist](docs/qa/PRODUCTION-FLOOR-POS-FIX-CHECKLIST.md), the [Team Lead queue checklist](docs/qa/TL-QUEUE-UAT-CHECKLIST-2026-12-18.md), and the [14 December UAT recheck](docs/qa/UAT-RECHECK-2026-12-14.md). The December 8 verification/deployment metadata below is historical. The database already includes security migration `20261213034925`, operational fixture-cleanup entry `20261213035404`, and the POS add-on migration; the 19 December pre-push check applied no database changes.

**Principal audit — 22 December 2026:** Read-only review of `main` / `77407b55` (graphify graph built at that commit) plus read-only SQL against live Supabase. Findings are in [§8A](#8a-22-december-2026-audit-findings-open-risks). Two items need action before further production schema work: **(1)** the migration ledger is out of sync between the repo and the live database (do not run `supabase db push`), and **(2)** demo login fails open and real data is already live. Everything below that says "verified 2026-12-08" is historical.

**Last Verified:** 2026-12-08 (`Asia/Manila`) — historical; live DB figures re-read on 2026-12-22 (see §8A)  
**Repository:** `https://github.com/thekirx/AutoDetailingandCarwash.git` (`main`; `2e88e261` at the 8 Dec verification, `77407b55` at the 22 Dec audit)  
**Live Deployment:** `https://www.hakumautocare.com` on Vercel (`main`, `dpl_DV77UBPvtb67qdg9oQruA74Nr3Yd`, full 3-environment E2E + multi-user/multi-branch isolation + `/break-ui` + `/design-taste-frontend` + `/find-bugs` + `/best-practices` + Chrome DevTools + DB audit verified live)  
**Database Baseline:** Live ledger (read 2026-12-22): `325` applied migration rows, latest `20261218103223` (`pos_service_addons`). The repo holds `333` files in `supabase/migrations/`, whose version prefixes do **not** match the ledger (see §8A). The 8 Dec figure was `322` through `20261206100000` (`qa_minimal_fixes`).  
**Production URL:** `https://www.hakumautocare.com`  
**Staging / Vercel Preview URL:** `https://hakumauto.vercel.app`  
**Vercel Project:** `hakum-auto-cares-projects/hakumauto` (`prj_0AKmODTyBBUBpMNksNe3OKVqp1n9`)  
**Supabase Project:** `lybxhpzzqqyqswvuwpxv` (`https://lybxhpzzqqyqswvuwpxv.supabase.co`)

This document is the single authoritative handoff guide for engineers, operations administrators, and owners assuming ownership or continuing development of Hakum Auto Care. Every architecture claim, file path, role gate, database constraint, and verification count below reflects the live system state on `main`.

---

## 1. Quick Reading Order Before Touching Code

1. [`CLAUDE.md`](CLAUDE.md) — Engineering rules, SMS compliance policy, Archify, and Graphify discipline.
2. [`CONTEXT.md`](CONTEXT.md) — Canonical domain glossary (Queue vs. Bookings, vehicle sizes, Daily Sheet money path, POS, Planner, Inventory, Loyalty).
3. [`HANDOFF.md`](HANDOFF.md) *(this document)* — Full-stack architecture, RBAC, DB/API contracts, QA hardening, verification suite, workstation AI fallback, and operational runbook.
4. [`docs/FULL_E2E_AUDIT_CHECKLIST_2026-12-08.md`](docs/FULL_E2E_AUDIT_CHECKLIST_2026-12-08.md), [`docs/REVISION_QA_CHECKLIST.md`](docs/REVISION_QA_CHECKLIST.md), [`docs/QA_MINIMAL_PLAN_CHECKLIST.md`](docs/QA_MINIMAL_PLAN_CHECKLIST.md), & [`docs/QA_AUDIT_REASSESSMENT.md`](docs/QA_AUDIT_REASSESSMENT.md) — Current client & developer QA checklists (`2026-12-08` full dual-domain E2E, `/break-ui`, `/design-taste-frontend`, DB & architecture audit + `33/33` revision items + F1–F7 verified live).
5. [`docs/GRAPHIFY.md`](docs/GRAPHIFY.md) & deep architecture sheets — [`GRAPHIFY_MEMORY.md`](docs/GRAPHIFY_MEMORY.md), [`GRAPHIFY_WORKFLOWS.md`](docs/GRAPHIFY_WORKFLOWS.md), [`GRAPHIFY_DB_DETAIL.md`](docs/GRAPHIFY_DB_DETAIL.md), [`GRAPHIFY_DB_FULL.md`](docs/GRAPHIFY_DB_FULL.md), [`GRAPHIFY_RLS.md`](docs/GRAPHIFY_RLS.md), [`GRAPHIFY_MONEY_PAYLOADS.md`](docs/GRAPHIFY_MONEY_PAYLOADS.md), [`GRAPHIFY_FRONTEND.md`](docs/GRAPHIFY_FRONTEND.md), [`GRAPHIFY_SEAMS.md`](docs/GRAPHIFY_SEAMS.md), [`GRAPHIFY_GAPS.md`](docs/GRAPHIFY_GAPS.md).
6. [`PROJECT_STATUS.md`](PROJECT_STATUS.md), [`CHANGELOG.md`](CHANGELOG.md), & [`docs/architecture-review.md`](docs/architecture-review.md) — Chronological engineering log and architecture overview.
7. **Testing the whole system:** [`docs/plans/2026-12-22-full-system-test-plan/RUN-ALL-TESTS.md`](docs/plans/2026-12-22-full-system-test-plan/RUN-ALL-TESTS.md) (master runbook) and §8B below. Read §8B before running any test that writes data or sends a message.

---

## 2. System Topology & Non-Negotiable Architecture Seams

| Layer | Technology & Entrypoints | Key Rules & Guarantees |
| --- | --- | --- |
| **Frontend SPA / PWA** | React `19.1` + React Router `7.6` + Vite `6.3` + Tailwind CSS `4.1` ([`src/App.jsx`](src/App.jsx), [`vite.config.js`](vite.config.js)) | Service worker via `vite-plugin-pwa` ([`public/push-sw.js`](public/push-sw.js), `devOptions` disabled locally to avoid stale Vite caches) + [`PwaUpdateBanner.jsx`](src/components/PwaUpdateBanner.jsx). |
| **Static SEO & Bot SSR** | [`scripts/prerender-seo.mjs`](scripts/prerender-seo.mjs) + [`vercel.json`](vercel.json) + `api/seo.js` | `npm run build` emits `60` static route HTML shells + `dist/sitemap.xml`. Search/social crawlers (`Googlebot`, `Bingbot`, `OAI-SearchBot`, `GPTBot`, `ChatGPT-User`, `Claude-SearchBot`, `PerplexityBot`, etc.) rewrite transparently to `/api/seo`. |
| **API Gateway (`/api/*`)** | `10` Vercel serverless files in `api/*.js` delegating to `server/*.mjs` (mirrored in Vite dev via `attachHakumApis`) | Every client `/api/*` call must match a gateway rewrite (`apiRouteContract.test.js`). Staff routes enforce active non-archived staff via [`server/staffAuth.mjs`](server/staffAuth.mjs) (`requireActiveStaff`, `resolveActiveStaff`). |
| **Database & Auth** | Supabase Postgres (`supabase/migrations/*`), PostgREST, Supabase Realtime, Auth | Never edit already-applied migration files; create forward migrations via `supabase migration new`. Never authorize from `user_metadata`; all authz reads live `staff_profiles` / `customers` / DB helpers (`current_user_role()`, `user_has_branch_access()`, `asa_has_grant()`). |
| **Money Path** | Client math in [`src/lib/posSale.js`](src/lib/posSale.js) & [`src/lib/sheetFormulas.js`](src/lib/sheetFormulas.js) paired with `SECURITY DEFINER` RPCs | All monetary values are integer minor units (**centavos**). Floor checkout uses `complete_pos_sale`; Queue-to-POS uses `send_queue_ticket_to_payment`; closeout uses `save_daily_sheet` → `submit_daily_sheet` → `review_daily_sheet` → `reopen_daily_sheet`. Retired RPCs (`run_payroll`, `submit_shift_close`, `review_shift_close`, `complete_payment`) remain revoked. |
| **Branch & Geo Discovery** | [`src/lib/branchGeo.js`](src/lib/branchGeo.js), `/api/ip-location` (`api/customer.js`) | Active public studios: `bacoor` (`Hakum Auto Care Bacoor`), `batangas` (`Hakum Auto Care Batangas City`). Coming-soon studios: `imus`, `dasmarinas` (`is_active = false, coming_soon = true, is_public = true`). Public/customer location discovery supports typed PH search, map pin, GPS, and `/api/ip-location` fallback (`nearestBranchSlug`). |
| **Customer Concierge** | `HakumChatbotHost` → `HakumChatbot` (`20261125180000_chatbot_widget_settings.sql`) | Deterministic engine (zero LLM API cost) blending static service/warranty specs with live catalog/branch/queue queries; owner toggles visibility and greeting in `/operations/settings/chatbot`. Hidden on `/operations/*`, `/admin/*`, `/app`, and `/queue/*/tv`. |

### `/api/*.js` Serverless Gateways (`10` Files under Hobby `12`-Function Cap)
`api/bookings.js`, `api/busybee-relay.js`, `api/customer.js`, `api/data-center.js`, `api/demo-login.js`, `api/finance.js`, `api/notifications.js`, `api/public-inquiry.js`, `api/seo.js`, `api/staff.js` — spanning `44` logical operation handlers verified by `npm run audit:api-auth`.

---

## 3. Navigation, Routes & RBAC Matrix

### Route Map Summary ([`src/App.jsx`](src/App.jsx))
- **Public & Marketing:** `/`, `/home`, `/services`, `/services/:slug`, `/shop`, `/tint-finder`, `/book` *(detailing-only)*, `/queue`, `/branches`, `/branches/:citySlug`, `/branches/:citySlug/:serviceSlug`, `/partnerships`, `/refer`, `/r/:code`, `/contact`, `/complaints`, `/events`, `/events/:slug`, `/blog`, `/blog/:slug`, `/f/:slug`, `/terms`, `/privacy`, `/cookies`.
- **Public Queue Kiosks / TV:** `/queue/:branch`, `/queue/:branch/tv`.
- **Customer Portal (`/account/*`, role `'customer'`):** `/signin`, `/signup`, `/account/set-password`, `/account`, `/account/queue`, `/account/book`, `/account/visit/:id?`, `/account/pickup/:id`, `/account/loyalty`, `/account/referral`, `/account/vouchers`, `/account/cars`, `/account/more`, `/account/blog`, `/account/events`.
- **Staff Operations (`/operations/*`, `ProtectedRoute allowedRoles={OPS_LOGIN_ROLES}` + `OpsRoleGate`):** `/operations/login`, `dashboard`, `queue`, `queue/new`, `queue/:id`, `bookings`, `planning`, `forms/results/:formSlug?`, `pos`, `finance`, `inventory`, `employees`, `payslips`, `my-advances`, `kpi`, `my-tasks`, `crm`, `rewards`, `memberships`, `vouchers`, `merch-shop`, `branches`, `cars`, `content`, `settings/*`, `history`, `notifications`, `broadcast`, `reports`, `system`, `audit`, `data-center`.

### Sidebar Structure ([`src/layouts/OperationsLayout.jsx`](src/layouts/OperationsLayout.jsx))
Command-shell roles render **only the 6 primary modules** at top level (`PRIMARY_COMMAND_MODULE_PATHS`), keeping secondary role-allowed pages organized inside a collapsible **`More`** group (`[data-command-more-toggle="true"]`):
1. `Floor Insight` (`/operations/dashboard`)
2. `Carwash Queue` (`/operations/queue`)
3. `Detailing` (`/operations/bookings`)
4. `Team P` (`/operations/planning`)
5. `POS` (`/operations/pos`)
6. `Financials` (`/operations/finance`)

Collapsed rail CSS in [`src/styles.css`](src/styles.css) hides `[data-collapsible="icon"] .command-rail-logo` and `.command-nav-btn > span`, showing only the compact `.command-rail-mark` at `820px` tablet/narrow viewports without text clipping or double logo marks.

### Production RBAC Roles ([`src/auth/permissions.js`](src/auth/permissions.js))
Active `OPS_LOGIN_ROLES` in `profile_role`:

| Role Key (`staff_profiles.role`) | Branch Scope | Core Operational Access | Key Restrictions |
| --- | --- | --- | --- |
| `BossMich` | All branches | Full Owner + Super Admin across all modules, Finance, RBAC, Settings, Data Center | — |
| `assistant_super_admin` | Configurable (`branches_all` grant) | General Admin capabilities controlled by `permission_grants` (`asa_has_grant`) | No Floor Board; cannot self-approve own Daily Sheet |
| `operations_lead` | All branches | Network-wide Queue + POS (`Modify` / `Return` only) + Bookings (incl. `Assign to branch`) + Planner + Financials + KPI + read-only Employees directory (`attendance_staff_directory`) | No Floor Board (`canAccessFloorBoard === false`); no attendance clock; CRM view-only |
| `admin` *(Branch Admin)* | Assigned branch(es) | Branch Queue + `For Payment` + POS (`Modify` / `Return` / `Daily Sheet`) + Inventory restock/recon + CRM + Branch Finance | No Discount button at POS; no Floor Board/Cars/Reports; cannot edit `services`/`products` catalog CRUD; RLS protects customers/transactions/expenses from destructive delete/update |
| `team_lead` | Assigned branch | Floor App: Carwash Queue, New Car intake, Time Clock, Detailing Board (assigned jobs onward), Staff registration | No POS access; cannot assign Booking Placeholders to a branch. Only role that sends carwash and Detailing jobs to payment, after Final Checking and only at their own branch |
| `sales` | Assigned branch | Detailing Bookings (incl. `Assign to branch`), Carwash Queue view, CRM, Planner, History | Refused POS; RLS + trigger block direct booking price/service edits |
| `staff` *(Crew)* | Assigned branch | Time Clock, My Tasks, Planning Forms, Cash Advances | No Floor Board (`Crew Floor` removed); refused Queue edit, POS, Financials; customer phone displays as `Restricted` when masked |
| `detailer` | Assigned branch | Detailing Bookings intake/in-progress/final-checking, Time Clock, My Tasks, Cash Advances | No Floor Board; cannot assign placeholders to a branch; trigger rejects any modification to booking `service_id`, `price_minor`, or `final_price_minor`; customer phone displays as `Restricted` |
| `marketing` | Company / scoped | CRM, Detailing Bookings, Planner, Notifications, Content | Refused POS & Floor Insight; RLS + trigger block booking price/service edits |
| `video_editor` | Company / scoped | Planner Calendar & My Tasks | Scoped strictly to content/planning tasks |
| `investor` | Assigned branch | Read-only Financials, Queue, Bookings, POS view, Vouchers | Cannot Modify, Return, or Charge in POS |

> **Deprecated role:** `cashier` remains in the DB enum for legacy rows only — do not assign it in new profiles.

---

## 4. Core Domain Workflows & Hardened Database Invariants

### A. One Row, Two Boards (`public.bookings`)
Both Carwash Queue tickets and Detailing jobs live in `public.bookings`, separated cleanly by `services.pay_category` via [`serviceKindFromPayCategory`](src/lib/serviceKinds.js):
- **Same-day Queue (`kind = service | package`):** `pay_category` in `('wash', 'general', 'addon', 'package', 'ppf')`. Allocates daily Manila-date queue numbers via `assign_daily_queue_number`. Wash Queue rejects detailing SKUs. `Polish`, `1 Step Detailing`, and `3 Steps Detailing` live strictly in `General` (`isBookingBoardService` / `filterFloorDetailingServices`) so Floor Insight and Detailing Board classify 1:1.
- **Multi-day Detailing (`kind = detailing`):** `pay_category = 'detailing'` (`ceramic-coating`, `paint-maintenance`, `nano-ceramic-tint`, `paint-protection-film`). Allocates persistent numbers via `assign_persistent_queue_number`. Public `/book` and `/api/public-book` only accept detailing SKUs. Completion outcome + optional photos are captured at `Final Checking` (with optional adjustment on `For Payment`), keeping POS payment mandatory before `Completed`.
- **Confirmed Pricing (`Polish`):** Active as `pay_category = 'general'` (same-day queue requiring crew) at `₱2,500 / ₱3,000 / ₱3,500 / ₱4,500` (`small` → `extra_large`). Super Admin adjustments on finished tickets require a reason (`price_edit_reason`) for both price overrides and car-size changes (`updateTicketVehicleType`).
- **Contact Privacy & Multi-Service Payment Guards (`20261201100000` / `20261202100000`):** Masked contacts for non-contact roles display `Restricted` (`formatCustomerContactDisplay`), never `No phone`. Migration [`20261202100000_handoff_fixes.sql`](supabase/migrations/20261202100000_handoff_fixes.sql) (applied live) prevents second-service handoffs on a multi-service visit from reopening completed `pos_handoffs`/`transactions` while safely reusing cancelled/pending slots (`pos_handoffs_booking_id_key`), preserves crew/transition guards while eliminating duplicate `queue_events` rows in `admin_override_queue_status`, and adds `attendance_staff_directory()` for scoped staff rosters.

### B. Queue State Machine, Crew Requirement & Override Guard
Status progression on the Floor:
`waiting` → `in_progress` → `final_checking` → (`Mark Redo` → `redo` → `in_progress` or `final_checking`) → `for_payment` (via `send_queue_ticket_to_payment`) → `completed` (via `complete_pos_sale`).

Hardened in [`20261129213500_qa_audit_hardening.sql`](supabase/migrations/20261129213500_qa_audit_hardening.sql) & [`20261130094700_fix_guard_booking_price_trigger.sql`](supabase/migrations/20261130094700_fix_guard_booking_price_trigger.sql):
1. **Crew Enforcement Across UI, Direct Triggers, and `SECURITY DEFINER` RPC:** Shared constant [`CREW_EXEMPT_PAY_CATEGORIES = ['ppf', 'detailing']`](src/queue/queueLogic.js#L437) + [`queueTriggerRequiresPresentCrew`](src/queue/queueLogic.js#L440) match the SQL checks in both direct triggers and `admin_override_queue_status()`. Any move into `in_progress` for non-exempt services fails with SQLSTATE `23514` (`"Assign at least one present crew member before starting service."`) unless `visit_has_present_crew()` passes.
2. **State Transition Table Inside `admin_override_queue_status()`:**
   - Rejects `completed` / `cancelled` tickets (`"Cannot override a completed or cancelled ticket."`).
   - Excludes already `completed` / `cancelled` sibling rows when updating a `visit_group_id`.
   - Allows overrides only to `('waiting', 'in_progress', 'final_checking', 'redo', 'cancelled')` — direct jump to `for_payment` is refused (`"Unsupported override status for_payment"`).
   - Valid `from -> to` map: `for_payment -> [final_checking, in_progress, waiting, cancelled]`, `final_checking -> [in_progress, waiting, redo, cancelled]`, `redo -> [final_checking, in_progress, waiting, cancelled]`, `in_progress -> [waiting, redo, cancelled]`, `waiting -> [cancelled]`.
3. **Modify RBAC (`bookings` Update Policy + Trigger):**
   - Replaced permissive `bookings_Operational staff update` with `bookings_Modify authorized roles update` restricted to `('BossMich', 'assistant_super_admin', 'operations_lead', 'admin', 'team_lead')` (+ branch check for `admin`/`team_lead`).
   - Trigger `trg_guard_booking_price_service_modify` (`guard_booking_price_service_modify()`) rejects edits to real columns `price_minor`, `final_price_minor`, or `service_id` by any other authenticated role (`detailer`, `sales`, `staff`, `marketing`) with SQLSTATE `42501`.
   - **Important Schema Trap:** `public.bookings` does **NOT** have a `base_price_minor` column (`base_price_minor` exists only on the queue view as `s.price_minor as base_price_minor`). Never reference `base_price_minor` in triggers or `.from('bookings').update(...)` payloads (`src/queue/queueApi.js` `updateTicketVehicleType` was patched in `64214a7b`).

### C. Average Waiting Time, Notes & POS Integrity
- **Average Waiting Time (`src/queue/daylightPresentation.js`, `src/queue/queueApi.js`):** Unified around today's `Asia/Manila` window (`isTodayManilaIso`, `averageWaitingMinutes`) with the legacy `> 1440` min `"—"` hide cap removed (`formatDaylightDuration`). `18` pre-Nov 20 stale Bacoor `waiting` rows were archived in `20261129213500`.
- **Notes Only:** Simplified ticket notes exclusively to `note_type = 'general'`; legacy Like/Dislike/General feedback tabs were removed.
- **POS Visit Integrity, Vouchers, Detailing Single-Select & Returned Orders (`src/lib/posSale.js`, `src/pages/PosPage.jsx`, `20261206100000_qa_minimal_fixes.sql`):**
  - `validateVisitHandoffIntegrity` checks sibling query errors (`siblingsError`) and verifies `sum(cart_visit_lines) === handoff.amount_minor`, blocking checkout instead of collapsing multi-line visits on error.
  - `Return to Queue` defaults cleanly to `final_checking` via `adminOverrideTicketStatus`, cancelling pending `pos_handoffs` and `pending_payment` `transactions` rows atomically. `sync_queue_assignments()` allows crew reassignment in `waiting`, `in_progress`, `final_checking`, and `redo` (preserving timed-in attendance & branch guards), so returned tickets can reassign crew and resend straight to payment without getting stuck or duplicating sales.
  - POS Voucher Apply/Remove (`preview_pos_promo_voucher`, `consume_pos_sale_promo_voucher`, `apply_booking_promo_voucher`) syncs pending `pos_handoffs.amount_minor` & `transactions.amount_minor`, lets Branch Admin pass server-verified booking voucher discounts (`assert_branch_admin_pos_cart`) while still blocking ad-hoc discounts, reconciles `sales.subtotal_minor = total_minor + discount_minor`, and keeps regular POS discount (`applyAdHocDiscount`) untouched.
  - Detailing single-select (`isDetailingPosLine`, `addLineToPosCart`, `guard_duplicate_detailing_booking`, `assert_pos_sale_integrity`) prevents duplicate detailing lines or `qty > 1` on a single job/visit.
  - Attendance clock-in & shift end (`src/lib/attendanceGeo.js`, `CrewAttendancePanels.jsx`, `attendanceApi.js`): deterministic `Present`/`Late` status from `Time in` vs branch `shift_start` (+5m grace), `Time out` hidden at clock-in behind `"Record time out / overtime"` (including legacy `checked_out_at === checked_in_at` rows via `buildOverrideDialogDraft`), default shift end `20:00` Manila across all 6 branches with live overtime badge.
  - Team Leader queue UX: `Year` omitted from Team Leader New Car intake (`showVehicleYearInQueueIntake`); existing modal queue tickets step through a guided 3-step wizard (`1 · Details & Crew` → `2 · Notes` → `3 · Actions`).

---

## 5. Production Security, Headers & Environment Variables

### Vercel Headers, CSP & Crons ([`vercel.json`](vercel.json))
- **Security Headers:** HSTS (`max-age=31536000; includeSubDomains; preload`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`.
- **Content Security Policy (`connect-src`):** Allows `'self'`, `https://*.supabase.co`, `wss://*.supabase.co`, `https://*.busybee.ph`, `https://app.brandtxt.io`, `https://api.open-meteo.com`, `https://nominatim.openstreetmap.org`, and standard Web Push hosts (FCM, Mozilla, Apple, WNS).
- **Crawl Separation:** `X-Robots-Tag: noindex, nofollow` applied to `/(api|operations|app|account)/(.*)` and top-level `/operations`, `/app`, `/account`.
- **Scheduled Crons (`4`):**
  - `30 0 * * *` → `/api/notifications?operation=points-shop-expiry`
  - `5 1 * * *` (09:05 Manila, after quiet hours; D-098) → `/api/notifications?operation=birthday-greetings`
  - `0 0 * * *` → `/api/notifications?operation=booking-reminders`
  - `15 0 * * *` → `/api/notifications?operation=maintenance-reminders`

### Environment Variable Surface (Names Only — Never Commit Secrets)
Defined in [`.env.example`](.env.example):
- **Client (`VITE_*`):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`, `VITE_SITE_URL`, plus local-only `VITE_DEMO_PASSWORD_*` for `vite dev` / QA scripts (**never** set `VITE_DEMO_PASSWORD_*` on production Vercel; Easy Login chips and the floating `VercelQuickRoleSwitcher` render only on `localhost` / `*.vercel.app` via the deepened `switchToDemoAccount` seam in `src/lib/demoSignIn.js` and return `404` / `0` DOM nodes on `www.hakumautocare.com`).
- **Server-only (`/api/*`):** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, `BUSYBEE_API_BASE_URL` (`https://app.brandtxt.io`), `BUSYBEE_API_KEY`, `BUSYBEE_CLIENT_ID`, `BUSYBEE_SENDER_ID` (`HAKUM`), `OWNER_SMS_PHONE`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `GEMINI_API_KEY`, `GEMINI_TTS_MODEL`, `GEMINI_TTS_VOICE`, `RESEND_API_KEY`, `RESEND_FROM`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_TTS_MODEL`, `PUBLIC_SITE_URL`, `CRON_SECRET`, `DEMO_LOGIN_ENABLED`, `INDEXNOW_KEY`.
- **QA Automation Env:** `DEMO_LOGIN_KEY` in local `.env` matches `DEMO_LOGIN_KEY_SHA256` on Vercel (`scripts/e2e-live-mutations.mjs` reads `process.env.DEMO_LOGIN_KEY` with zero hardcoded repo default).

---

## 6. Verification & QA Evidence

> **Historical (8 Dec 2026):** this table was verified when the DB was at `20261206100000_qa_minimal_fixes.sql` / `322` migrations. It has not been re-run in full since; the 22 Dec audit only re-read the live ledger, RLS and function privileges (§8A). Live DB (`20261206100000_qa_minimal_fixes.sql`, `322` migrations) and Vercel production (`https://www.hakumautocare.com`, `0` runtime errors) verified cleanly across local, Archify, rolled-back live SQL, and live production Playwright suites below.

| Suite / Command | Scope & Target | Verified Result |
| --- | --- | --- |
| `npm run lint` | Entire JS/JSX codebase (ESLint) | Passed (`0` errors; repo has no TypeScript `tsconfig.json`) |
| `npm run audit:api-auth` | All `44` `/api/*` logical handlers | Passed (`0` unauthenticated / unscoped findings) |
| `npm run check` | `check:planning`, `check:portal`, `check:settings-auth`, `check:customer`, `check:live-queue` | All `5` checks passed (`ok`) |
| `npm test` | [`scripts/run-unit-tests.mjs`](scripts/run-unit-tests.mjs) | `3001 / 3001` passed (`0` failed, incl. `6/6` `tests/e2eAuditFixes20261208.test.js`, `8/8` `tests/securityAndBestPractices20261208.test.js`, `5/5` `tests/multiBranchAndPolish20261208.test.js`, & `20/20` `tests/qaMinimalFixes.test.js`) |
| `npm audit --omit=dev` | Production runtime dependency tree | `0` vulnerabilities (down from `27` after moving CLI/build tools to `devDependencies` + non-breaking `npm audit fix`) |
| `npm run build` | `vite build && node scripts/prerender-seo.mjs` | Passed cleanly (`60` static route shells + `dist/sitemap.xml` + PWA precache) |
| `npm run test:browser` | Playwright/Puppeteer public & flow checks against local `vite preview --port 4173` | `41 / 41` passed (`6` suites, `0` failed) |
| `npm run archify:audit` | Architecture spec validation (`12/12`) + drift/cycle/boundary diagnosis | Passed (`12/12` specs valid, `verdict=none-found`, `unmapped=0`, `ambiguous=0`, `ARCHIFY_EXIT=0`) |
| Live Chrome DevTools, Multi-Branch & 3-Env E2E | `43` internal links across `localhost:5173`, `hakumauto.vercel.app`, `www.hakumautocare.com` + `17` DevTools pages + live multi-branch `admin`/`admin2`/`tl`/`tl2`/`crew3` checks | `0` console errors/warnings, `0` 4xx/5xx, `0` unlabeled controls, `1` `<h1>` per page (`17/17`), `/book` CLS `0.070`, `/queue/bacoor` CLS `0.118`, `/signin` switcher clickable @`1280px` & `390px`, `0` cross-branch leakage across all `34` active staff |
| `Rolled-back live SQL verification` | F5 walk-in & handoff vouchers, F6 detailing duplicate/`qty>1` guards, F7 returned POS crew reassign/redo/resend, 4-order reconciliation, `5.1` notes RLS | Passed on live `lybxhpzzqqyqswvuwpxv` inside `ROLLBACK` (`ZZQ1001–ZZQ1003` untouched) |
| `BASE_URL=https://www.hakumautocare.com npm run e2e:sidebar-820` | Live `https://www.hakumautocare.com` at `820px` collapsed & `1280px` expanded | Passed (`6` primary modules + `More`, `0` overflow/clipping) |
| Live production Playwright E2E (`Hakum_QA_Minimal`) | Live `https://www.hakumautocare.com` across `team_lead`, `admin`, `BossMich` (`1.2` 390px mobile, F1/F2 attendance & `20:00` settings, F3/6.2 Polish, F4 3-step wizard, `2.2` wait KPI, `2.6` change-1-service, `4.3` VK24YK voucher + regular POS discount, `4.5`/F7 live return→crew→redo→start→resend, `5.1` cross-role notes, `6.1`/F6 Ceramic single-select) | All checks passed (`0` page errors; all temporary records cleaned up) |
| `node scripts/e2e-nav-walk.mjs` | Live `https://hakumauto.vercel.app` full 11-role navigation walk | `129 / 129` routes (`backendFindings: []`, `0` 4xx/5xx) |
| Vercel Runtime Errors | `get_runtime_errors` (`prj_0AKmODTyBBUBpMNksNe3OKVqp1n9`) | `0` runtime errors |

---

## 7. Workstation Fallback AI Setup (FreeLLMAPI Desktop + Coding CLIs)

Installed on this developer Windows workstation (`2026-11-30`) so coding work can continue seamlessly in Antigravity's terminal when Antigravity IDE quota runs out:

> **Important architectural boundary:** Antigravity IDE and `agy` CLI use Google's managed model service (`oauth-personal`) and cannot swap their built-in IDE chat brain directly to an OpenAI/Anthropic proxy URL. Instead, **FreeLLMAPI Desktop** serves a local OpenAI (`/v1`) + Anthropic (`/`) + Gemini (`/v1beta`) gateway on `http://127.0.0.1:31415` paired with isolated `claude-free` and `gemini-free` terminal wrappers.

### Installed Components & Paths
- **FreeLLMAPI Desktop (`v0.16.55`):** `C:\Users\jcuad\AppData\Local\Programs\freellmapi-desktop\FreeLLMAPI.exe` (verified SHA-512 against official `tashfeenahmed/freellmapi` `latest.yml`; Start Menu shortcut `FreeLLMAPI.lnk`).
- **Gateway Data & Config:** `C:\Users\jcuad\AppData\Roaming\FreeLLMAPI\`
  - SQLite DB: `freeapi.db` (7 keyless providers active by default + signed monthly catalog; `338` `/v1/models` and `334` `/v1beta/models` active).
  - Saved unified key (BOM-free UTF-8, do **not** commit): `C:\Users\jcuad\AppData\Roaming\FreeLLMAPI\unified-key.txt`
  - Isolated Claude overrides: `C:\Users\jcuad\AppData\Roaming\FreeLLMAPI\claude-settings.json`
  - Isolated Gemini CLI home: `C:\Users\jcuad\AppData\Roaming\FreeLLMAPI\gemini-home\.gemini\settings.json` (`selectedType: "gemini-api-key"`)
- **Non-Destructive CLI Launchers (on `PATH` in `C:\Users\jcuad\.local\bin\`):**
  - Shared PowerShell launcher: `C:\Users\jcuad\.gemini\bin\freellmapi-fallback.ps1`
  - `freellmapi-start` (`.ps1` / `.cmd`) — starts `FreeLLMAPI.exe` safely even inside Antigravity's terminal (temporarily clears Antigravity's inherited `ELECTRON_RUN_AS_NODE=1` before launching Electron so it boots its tray GUI + HTTP server cleanly) and waits for `127.0.0.1:31415`. Supports `freellmapi-start -SetKey` to rotate/re-save the unified key.
  - `claude-free` (`.ps1` / `.cmd`) — runs `C:\Users\jcuad\.local\bin\claude.exe` with `--settings ...\claude-settings.json` (cleanly overriding `~/.claude/settings.json`'s default MiniMax URL/token without editing your paid config). Verified live (`claude-free -p` → `READY`).
  - `gemini-free` (`.ps1` / `.cmd`) — runs `C:\Users\jcuad\AppData\Roaming\npm\gemini.cmd` with process-scoped `GEMINI_CLI_HOME`, `GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:31415`, and `GEMINI_API_KEY`, leaving `C:\Users\jcuad\.gemini\settings.json` untouched. Verified live (`gemini-free --skip-trust -p` → `READY`).

### Recommended FreeLLMAPI Key Boost
Currently only the `7` zero-key providers are enabled (`aihorde`, `aisense`, `halx`, `keenable`, `kilo`, `ovh`, `parallel`), which gives fallback access immediately (`Qwen3.6-27B`, etc.), though some keyless routes reject structured JSON `response_format` queries on Gemini CLI first attempts before failing over. Open `http://127.0.0.1:31415` → **Keys** and add at least one free-tier API key (**Google AI Studio**, **Groq**, **Cerebras**, or **OpenRouter**) for fast, high-quota coding sessions.

---

## 8. Open Owner Actions, Troubleshooting & Guardrails

### Remaining External / Owner Actions
| Item | Owner | Current Status & Action Required |
| --- | --- | --- |
| **Isolated Supabase Staging Branch / Project** | Owner / DevOps | Production Supabase (`lybxhpzzqqyqswvuwpxv`) currently has no staging branch. Provision a dedicated staging project/branch before running future destructive schema or mutation QA. |
| ~~New private QA key (D-081, 25 Dec)~~ **Done 25 Dec** | — | New key made on this computer (home folder `.hakum-qa`, never printed), hash set on Vercel (Production + Preview), deployed. `npm run probe:envs`: both addresses PASS and the retired key is refused. To use easy login by hand, read the key from that file and open the Vercel link once with `?qa=<key>`. Details: `docs/system/ENVIRONMENTS.md`. |
| **Turn off demo login (overdue)** | Owner | Production already holds real data (see §8A). Set `DEMO_LOGIN_ENABLED=false` on Vercel, set a private `DEMO_LOGIN_KEY_SHA256`, and disable or archive the demo/QA accounts. Code currently fails open (§8A, item 2). |
| **External SEO & Business Profile Links** | Owner / Marketing | Verify Google Search Console & Bing Webmaster Tools point to `https://www.hakumautocare.com/sitemap.xml` and Google Business Profiles link to `/branches/batangas` and `/branches/bacoor`. |
| **Staff Device Web Push Enrollment (`BUG-062`)** | Branch Admins / TLs / ASA | `public/push-sw.js` and `/operations/notifications` are live; floor devices still need per-device **"Enable alerts"** opt-in. |
| **Supabase Auth SMTP & HIBP Protection** | Owner | Configure custom SMTP in Supabase Auth Dashboard (`smtp_host` unset) so password resets land reliably; HIBP leaked-password toggle requires Supabase Pro+. |
| **FreeLLMAPI Provider Keys (Workstation)** | Developer | Add Google AI Studio / Groq / Cerebras free keys under `http://127.0.0.1:31415` → **Keys** for fast fallback throughput in `claude-free` / `gemini-free`. |

## 8A. 22 December 2026 Audit Findings (Open Risks)

Method: graphify graph at `77407b55` (12,132 nodes / 36,393 edges / 677 communities, no import cycles) + project markdown review + **read-only SELECT queries** against `lybxhpzzqqyqswvuwpxv`. Nothing was changed in the database. Treat every item here as open until a commit or ledger entry says otherwise.

### Live database facts (read 2026-12-22)
- `325` rows in `supabase_migrations.schema_migrations`; latest `20261218103223_pos_service_addons`.
- RLS enabled on `100 / 100` public tables; `283` policies; `0` `SECURITY DEFINER` functions in `public` without a pinned `search_path`.
- Row counts: `1,957` customers, `7,375` bookings, `7,386` sales (first `2025-06-02`, last `2026-12-18`), `672` daily sheets, `34` active staff, `58` auth users (`32` look like demo/QA accounts).

### Findings, in priority order
1. **Migration ledger out of sync (high).** `supabase/migrations/` has `333` files; the live ledger has `325` rows; the two sets share **zero** version identifiers (remote versions were stamped at apply time, local files were hand-numbered). Example: live `20261218103223_pos_service_addons` vs file `20261218120000_pos_service_addons.sql`. Local also has duplicate versions `20260819120000` and `20260819140000`. Some live entries have no file (for example the `20261213035404` fixture cleanup). **Action:** dump the remote ledger, reconcile with `supabase migration repair`, de-duplicate the two local timestamps, and add a CI check that fails when the sets diverge. Until then, never `db push` to production.
2. **Demo login fails open (high).** `server/demoLoginApi.mjs` enables the route unless `DEMO_LOGIN_ENABLED === 'false'` and falls back to a hard-coded `QA_KEY_SHA256` when `DEMO_LOGIN_KEY_SHA256` is unset. **Action:** require `DEMO_LOGIN_ENABLED === 'true'`, remove the fallback key, set the flag to `false` on production, and disable the demo/QA accounts.
3. **`anon`-executable `SECURITY DEFINER` functions (medium).** `12` functions: `get_public_chatbot_settings`, `get_public_home_stats`, `get_public_ops_form`, `get_public_queue_counts`, `get_public_queue_floor`, `get_public_queue_numbers`, `get_public_service_starting_prices`, `get_public_shop_catalog`, `referral_program_settings`, `submit_public_ops_form` (all intentional public surface), plus `is_operational_staff` (returns boolean) and `sync_pos_handoff_from_booking` (returns trigger, so not callable over PostgREST). **Action:** revoke `anon` EXECUTE on the last two unless something needs them.
4. **No isolated staging database (medium).** Rolled-back live SQL checks run against production, which now holds real history. Provision a Supabase branch/staging project before more destructive QA.
5. **Uncommitted local work at audit time (now committed in `177bbfd2` / `7c1795bc`, 22 Dec).** `src/App.jsx` wraps `settings/pos` and `settings/daily-sheet` in `gate('settings', …)` (closes an ungated-route gap); `src/pages/PosPage.jsx` de-duplicates pending handoffs client-side (`uniquePendingHandoffs`) — confirm the DB unique pending-handoff guard actually holds rather than relying on the filter; `package.json` adds `test:system` and `@playwright/test`. Add a test asserting every `/operations/settings/*` route is gated.
6. **Documentation hygiene.** The markdown index is ~1,536 files, about two-thirds generated (`graphify-out/wiki`, `e2e-evidence`); `670` documentation nodes are isolated in the graph; the `ref_node_assert` community (QA scripts) has cohesion `0.009`. Keep authored docs separate from generated output and link orphan docs to the code they describe.
7. **Credential hygiene.** A Supabase access token was pasted into a chat session during this audit; rotate it. Never store tokens in this repo or in notes.

### 22 Dec 2026 UAT fixes (Team Lead queue) — committed and pushed to `main` (deploy not yet confirmed)

> Commits pushed 22 Dec: `177bbfd2` (queue, POS de-dupe and settings gating, both migrations' files), `7c1795bc` (Playwright system tests), `fec95edf` (graph refresh). Whether Vercel is serving them is **unconfirmed** (see [§8B](#8b-full-system-test-program-planned-22-dec-2026), gate G0).
- **Year hidden for Team Leads** everywhere on `QueueTicketEditor` (`formatQueueVehicleLabel` in `src/queue/queueLogic.js`). Other roles still see it.
- **One open ticket per car per branch.** `createQueueTicket` now refuses a plate that already has an open ticket (waiting / in progress / final check / for payment / redo) and tells the Team Lead to use *Add service*. Same-visit extra services and detailing/PPF are not blocked.
- **Plain-language queue cards** (`describeTicketTime`, `visibleQueueSummary` in `src/queue/daylightPresentation.js`; card + CSS in `src/components/ops/DaylightQueueCard.jsx`, `src/styles/ops-daylight.css`): plate and queue number first, then a labelled time ("Waiting 12 min", "Washing 1h 5m", "Checking 4 min"), then car and customer, services, crew, and one big action. Summary tiles a role cannot count (e.g. "To pay" for Team Lead) and empty "Average/Longest wait" are hidden instead of showing a dash. "Repeat customer" stays as a small tag.
- **Cross-branch "duplicate" in POS (NIK3577) is seeded demo data**, one for_payment row per branch with matching ids; POS already shows a branch badge. No code change.
- **No stuck tickets today.** Re-read on 22 Dec: no wash/package ticket is `in_progress` without crew; the only no-crew rows are 3 seeded `redo` fixtures (`ZZB0280`, `ZZB0330`, `ZZT0321`). Nothing was cancelled or deleted. No open duplicate plates exist.
- **Screenshots:** `docs/qa/tl-queue-2026-12-22/` (before and after at 390 px, plus 1280 px, New car at 375 px, and the open-ticket sheet at 375 px).
- **Tests:** `tests/queueVehicleLabel.test.js`, `tests/queueDuplicatePlate.test.js`, `tests/tlQueuePlainLanguage.test.js`. Full suite 3042/3042 (re-run before the push), lint clean, `npm run build` and `npm run check` exit 0, browser suite 41/41. `tests/rlsHelperSubselects.test.js` was added with the RLS migration.
- **Applied to production on 22 Dec 2026** via the Supabase Management API (HTTP 201, no error): `supabase/migrations/20261222120000_guard_duplicate_open_queue_plate.sql`, a database backstop trigger for the duplicate-plate rule (insert-only, existing rows untouched). It was **not** stamped in `supabase_migrations.schema_migrations`,. Verified after apply: trigger present, `SECURITY DEFINER`, no `anon`/`authenticated` execute, and a rolled-back duplicate insert for an open ticket was refused with the app message. Do not use `supabase db push` while the ledger is out of sync (finding 1).

### Live database health review (22 Dec 2026, read-only)
Postgres 17.6, 70 MB, connected as `postgres` through the Management API. Every query was a SELECT or a rolled-back probe; nothing was changed except the already-recorded guard migration.
- **Healthy:** table cache hit 100%; no table without a primary key; no foreign key without an index; no invalid index; RLS on all public tables; `pg_stat_statements` on; autovacuum healthy (dead rows under 4% everywhere).
- **Slow under RLS (real finding).** `expenses` reads in 4 ms as `postgres` but 638 ms as a real super admin (about 160x), because the `expenses_select` policy calls `is_super_admin()`, `asa_has_grant()`, `current_user_role()` and `user_has_branch_access()` once per row. `finance_daily_pl` (mean 3.9 s, 424 calls), `finance_customer_retention` (2.9 s), `expenses` (2.5 s) and `crew_kpi_summary` (1.4 s) are the slowest app queries. Fix, once approved: wrap each helper call in the policy as `(select fn())` so Postgres evaluates it once per query, then re-time. Needs a guarded migration and a role-by-role access test (super admin, assistant, admin, investor).
- **Supabase advisors:** security: 1 ERROR (`booking_contacts` is a `security_invoker=false` view; its own WHERE clause enforces access and it is granted to `authenticated`/`service_role` only), 3 INFO (`event_registrations`, `queue_number_counters*` have RLS but no policy: fine for server-only tables), 12 WARN anon-executable `SECURITY DEFINER` functions (finding 3), 85 WARN authenticated-executable ones, 1 WARN leaked-password protection off (Auth setting, owner to enable). Performance: 67 unused indexes (all small, leave until there is real traffic), 3 `multiple_permissive_policies` (`bookings`, `pos_handoffs`, `queue_events`).
- **Operations data.** Last sale, booking, attendance and queue event are all dated **18 Dec**; only 3 paid sales and 9 attendance rows in the last 30 days, against 91 bookings created. Either the floor is not running through the system yet, or tickets are being created and not paid. 3,908 of 7,375 bookings are seeded fixtures (`00202611-` ids).
- **Stale open tickets** (older than 3 days, all non-current): 3 `in_progress` (2 seeded, plus TRY1001 from 18 Dec with crew), 4 `final_checking` (2 are `ABC7643` from 29 Sep), 6 `for_payment` (NIK3577 x2, ZZB0479, ZZQ1002, ZZQ1003 x2), 3 `redo`. This corrects the earlier "no stuck tickets" note, which only covered in-progress/redo without crew. All are QA or seeded plates; none was touched. Cancel them with a reason, never delete, once you confirm they are fixtures.
- **Invariant breaks to clean up:** 1 `for_payment` ticket (`ZZQ1003`, Bacoor) has no pending POS handoff, so it never appears at the cashier; 20 completed bookings have no `completed_at` (Aug to Nov); 24 cancelled bookings have no `cancellation_reason` and no `cancelled_at` (QA plates such as `QAF745`, latest 13 Dec); 2 completed QA bookings have no price. None are seeded ids, so a real path once skipped the reason/timestamp. The queue UI now requires a reason; a database check for it is a good follow-up.
- Not a problem: `messages_payload_exclusive` NOT VALID is a Supabase Realtime internal table. `auth.custom_oauth_providers` duplicate index is Supabase-managed.

### RLS speed-up migration (applied to production 22 Dec 2026)
`supabase/migrations/20261222140000_rls_helper_subselects.sql` rewrites 8 read policies (`expenses`, `vehicles`, `customers`, `user_notifications`, `queue_assignments`, `queue_events` x2, `staff_profiles`) so role helpers run once per query instead of once per row. Access rules are unchanged; it uses `ALTER POLICY ... USING` only (no write policy, no gap), refuses to run unless every policy still has the exact text it was written against (md5 guard) and every helper is `STABLE`, and is registered in `GUARDED` in `tests/guardedMigrationContract.test.js`. Tests: `tests/rlsHelperSubselects.test.js`.
- **Proof, run against production inside a transaction that was rolled back:** 11 roles x 9 tables, row count and a hash of the visible rows identical before and after (**0 mismatches**). Typical reads, before to after: `expenses` admin 3,087 to 20 ms, investor 4,070 to 18 ms; `finance_daily_pl` admin 3,057 to 30 ms; `queue_events` admin 11,356 to 117 ms; `vehicles` admin 1,203 to 6 ms; `crew_kpi_summary` crew/sales/marketing about 3 s to under 10 ms.
- **Still slow after it:** `queue_assignments` and `crew_kpi_summary` for **team lead (4.7 s)** and investor (1.7 s), because a team lead's branch check still calls `can_read_queue_assignment()` per row. Fix later with a small `SECURITY DEFINER` function returning the team lead's branch booking ids.
- **Applied** on 22 Dec 2026 through the Management API (HTTP 201, no error). Post-apply check as 11 real roles: visible row counts identical to the rolled-back probe (0 differences); only team lead and investor on `queue_assignments` / `crew_kpi_summary` remain slow. It was not stamped in `supabase_migrations.schema_migrations`, so do not use `supabase db push` (finding 1); the migration refuses to run twice. Roll back by re-creating the 8 policies with their previous text (guard hashes in the migration identify it; old text is in the "Live database health review" queries).

### Graph hot spots worth knowing
`public.bookings` (177 edges) and `PosCounterPage()` (168 edges) are the domain god nodes. `public.assert_branch_admin_pos_cart()` is the highest-betweenness bridge, joining `public.bookings`, `promo_voucher_redemptions` and `queueLogic.js`: changes to the Branch Admin POS rule must be made in the database and the client together.

---

## 8B. Full-system test program (planned 22 Dec 2026)

**Status:** planned only. No phase has been run. No fix was made as part of planning. The plan folder is **uncommitted** (`docs/plans/2026-12-22-full-system-test-plan/`, 73 files) and contains the owner's own phone number as test data, so review it before committing or sharing.

### Where everything is
| What | Path |
|---|---|
| Master runbook to call (phases, gates, commands, recording rules) | `docs/plans/2026-12-22-full-system-test-plan/RUN-ALL-TESTS.md` |
| Goal, scope, phases P0–P7, user types | `…/README.md` |
| Safety, gates D1–D5, tagging, cleanup | `…/00-ENVIRONMENT-AND-SAFETY.md` |
| Test customer, plates, staff accounts | `…/01-TEST-DATA.md` |
| Role navigation and permission tests | `…/02-ROLE-ACCESS-MATRIX.md` |
| Account creation (5 paths), every ticket status, notifications, daily-ops script, payroll, maintenance, devices, simplification | `…/03` to `…/10` |
| **Input/error validation matrix** (every field's valid and invalid input, exact messages, API and DB refusal probes) | `…/14-INPUT-AND-ERROR-VALIDATION-MATRIX.md` |
| **Playwright plan** (T1 mocked UI, T2 live backend, T3 real devices; global guards) | `…/15-PLAYWRIGHT-SUITE-PLAN.md` |
| **Backend + frontend error sweep** (baseline S-0, S-1, S-2; DB invariant SQL INV-01…10) | `…/16-BACKEND-FRONTEND-ERROR-SWEEP.md` |
| **Master checklist** (one tick-list for the whole program) | `…/17-MASTER-CHECKLIST.md` |
| **Test strategy and best practices** (34 test kinds for this stack, tool and status for each, tooling gaps, rules) | `…/18-TEST-STRATEGY-AND-BEST-PRACTICES.md` |
| Run tracker and defect format | `…/11-EXECUTION-TRACKER.md` |
| Known baseline problems (do not re-report) | `…/12-KNOWN-BASELINE-ISSUES.md` |
| Brief-to-plan coverage, route coverage, 15 open questions | `…/13-COVERAGE-AND-OPEN-QUESTIONS.md` |
| One folder per user type (`README`, `USER-FLOW`, `DATA-FLOW`, `TEST-PLAN`) | `…/roles/00-guest-public` … `…/roles/12-investor` |

Run it by asking Claude Code: `Run @docs/plans/2026-12-22-full-system-test-plan/RUN-ALL-TESTS.md` (or `phase P1`, `role team-lead`, `case LC-09`, `day`, `resume`, `report`). Evidence goes to `docs/qa/full-system-2026-12-22/` (`STATE.md` is the resume point).

### Scope the owner set
Make the **system** (not the landing page) functional with no front-end or back-end bugs and easy for many non-technical users: every page, route and button for every role, responsive on phones, push and in-app notifications on all devices; account creation by Team Lead walk-in then customer claim, by customer self sign-up, by guest booking, and by the owner for staff; every ticket status; maintenance and loyalty; attendance for crew and Team Leads; payroll and the Daily Sheet; end-of-day POS. Test customer: **Joax Cuady**, Toyota Veloz plate **DB4135** (phone in `01-TEST-DATA.md`). Any step that texts or pushes to that number needs an explicit yes first.

### CI (added 22 Dec 2026, local and uncommitted)
`.github/workflows/ci.yml` runs on pull requests and pushes to `main`: lint, `npm test`, `npm run check`, `audit:api-auth`, build, a bundle scan for `sbp_` tokens / service-role keys / JWTs (all **blocking**), plus the Playwright system suite and the Puppeteer browser suite (**advisory** until each is green on a real GitHub runner), and `npm audit` (**advisory**: `papaparse` < 5.7.1 has an open high-severity CSV-parsing DoS, GHSA-2m3w-6mh6-8j3w; a compatible fix exists via `npm audit fix`). It uses placeholder Supabase values (`https://ci-placeholder.supabase.co`), reads **no** repository secret, and cannot reach production. Pinned by `tests/ciWorkflowContract.test.js` (11 tests, revert-proved). **Not yet run on GitHub**: Node 24 on Linux is untested. Each step was run locally with the same placeholder env: lint, 3,053 unit tests, `check`, `audit:api-auth`, build and the bundle scan all pass; the Playwright system suite passes **68/68 in 17.4 min** (2 workers, so its job limit is 40 min); the Puppeteer browser suite passes 37/41, the 4 failures being tests that assert "no console errors" and cannot get a response from the placeholder Supabase host (job stays advisory until those tests route Supabase to fixtures). To make the system suite work with any Supabase URL, `system-playwright/fixtures/app.js` now derives the session storage key from `VITE_SUPABASE_URL` (it used to hard-code the production project ref, so every signed-in test failed under a placeholder URL). Not covered yet: gitleaks, WebKit/Firefox, axe, bundle budget, nightly staging runs.

### Playwright reality check (read before trusting a green run)
`npm run test:system` **intercepts every `*.supabase.co` request** (`system-playwright/fixtures/app.js`). It proves the front end against scripted data, not the real database, RLS, triggers, RPCs, `/api/*`, push or SMS. The plan therefore adds a live-backend tier (T2, staging or tagged production) and real-device checks (T3). Do not report "tested" on T1 alone.

### Decisions still open (block P3–P5)
- **D1** run on a staging database or on production with tagged rows? Recommended: staging. There is **one** Supabase project; `https://hakumauto.vercel.app` is a Vercel preview that uses the **same** database, so it is not a sandbox.
- **D2** production tagging/cleanup acceptance. **D3** which numbers may receive test SMS, and whether the shop-wide SMS kill-switch (`app_settings.sms_notifications`) may be touched. **D4** real iPhone/Android/desktop devices. **D5** run window.
- **G0** confirm the 22 Dec commits (`177bbfd2`, `7c1795bc`, `fec95edf`) are actually live. A check of the live bundle for the new Team Lead subtitle was inconclusive on 22 Dec.

### Existing automation and what it touches (verify the header before first use)
| Command | Purpose | Writes? |
|---|---|---|
| `npm test`, `npm run lint`, `npm run build`, `npm run check`, `npm run audit:api-auth` | unit, lint, build, contract checks | no |
| `npm run test:browser` (needs `vite preview` on 4173) | 41 browser tests | no |
| `npm run test:system` | Playwright, 17 personas, desktop + iPhone 13 | writes are intercepted |
| `npm run e2e:nav-walk`, `e2e:role-qa`, `e2e:money-path`, `e2e:responsive` | navigation, role allow/deny, money tabs, viewports | read-only per header |
| `scripts/e2e-attendance.mjs` | attendance schema + geofence helpers | header mentions a "CRUD override"; read the script before running |
| `scripts/_tl-responsive-validation.mjs` | Team Lead overflow/touch targets | rewrites tracked `e2e-evidence/responsive-validation/results.json`; restore with `git checkout` |
| `npm run e2e:daily-sheet-money` | Daily Sheet money path on sandbox day 2000-01-03 | writes (sandbox day) |
| `npm run e2e:lifecycle-flops`, `scripts/e2e-lifecycle-day.mjs`, `scripts/e2e-maintenance-arrive.mjs`, `scripts/e2e-customer-notify-crm.mjs`, `scripts/e2e-live-mutations.mjs` (needs `ALLOW_LIVE_WRITES=yes`) | shop-day, maintenance, notify | **write to production**; some attempt SMS/push |
| `npm run e2e:push-real` | real Web Push in installed browsers | **sends real push** |
| `npm run e2e:db-refusals` | RBAC refusal probes | has write-like calls; check first |

### Findings made while planning (open, not fixed)
- Menu gaps: crew, Team Lead and detailer have **no Payslips entry**, so where they see their pay is unclear (`src/auth/permissions.js`).
- `docs/PAYROLL/*` and `docs/POS/04-END-OF-SHIFT.md` describe the **pre-Daily-Sheet** model; the Daily Sheet replaced End of shift, Payroll and My pay on 1 Oct 2026. Read `docs/daily-sheet/README.md` first.
- Unclear which grant lets a General Admin approve a Daily Sheet (`finance_view` vs `finance_write`).
- Owner menu has about 38 entries; see `10-SIMPLIFICATION-CANDIDATES.md` (hypotheses only until real-user testing).

### Working notes for the next session
- Passwords for demo accounts are **not** in the repo or env here; the dev "QA Switch" signs in as demo personas against **real** production auth. The earlier Supabase management token was pasted into chat: **rotate it**; never store it.
- Windows: Node ES imports of absolute paths need `file:///C:/...` URLs; the `gh` on this machine is an unrelated npm package, so use `git` and the GitHub web UI.
- Cancelled/archived, never deleted. Never `supabase db push`.
- Baseline data (stale seeded tickets, `ZZQ1003`, rows missing `completed_at`, slow team-lead/investor reads) is listed in `12-KNOWN-BASELINE-ISSUES.md`.

---

### Troubleshooting Quick Triage
- **Windows Shell Rule:** Always run commands in PowerShell using `; if ($LASTEXITCODE -eq 0) { ... }` instead of `&&` (Windows PowerShell 5.1 stops on `&&`).
- **Design Token CI Failure (`tests/designTokenConsistency.test.js`):** Do not introduce raw hex literals into JSX components — reuse existing design tokens / CSS classes.
- **Migration Contract CI Failure (`tests/guardedMigrationContract.test.js`):** New SQL migrations altering functions/tables must include idempotent guards (`to_regclass` / `to_regprocedure` or explicit `EXEMPTED` entry only for trivial trigger patches), use `SET search_path`, and must never run against production without owner consent.
- **API Auth Contract Failure (`audit:api-auth` / `apiRouteContract.test.js`):** Any new route under `/api/*` must update `vercel.json` rewrites and enforce `requireActiveStaff` / `resolveActiveStaff` unless explicitly added to the audited public list.
- **Rollback Strategy:**
  - **Frontend / Serverless API:** Instant Vercel rollback via dashboard (`hakum-auto-cares-projects/hakumauto`) to previous `READY` deployment (e.g., `dpl_6yWmoxa1Cn21g8tKfU1nuPovdm2d`), or `git revert <sha> && git push origin main`.
  - **Database:** Supabase does not auto-revert migrations; author a forward fix migration via `npx supabase migration new <name>` and verify it against local/staging rules. **Do not run `npx supabase db push` against production until the migration ledger is repaired (§8A, item 1)** — the local and remote version sets share no versions, so a push would try to replay hundreds of already-applied migrations. Until then, apply a single reviewed migration deliberately and record the version it receives.
- **FreeLLMAPI Starts as Node Instead of GUI Inside Antigravity Terminal:** Caused by inherited `ELECTRON_RUN_AS_NODE=1`. Always start via `freellmapi-start`, `claude-free`, or `gemini-free` (which clear `ELECTRON_RUN_AS_NODE` cleanly for the spawned Electron process).

---

## 9. Handoff Acceptance Checklist
- [x] Architecture, domain seams (`Queue` vs `Bookings`), APIs (`10` gateways / `44` handlers), and DB triggers/policies documented accurately (`20261206100000_qa_minimal_fixes` live on Supabase + verified on Vercel).
- [x] All `33` client revision items + `Hakum_QA_Minimal` findings (`F1`–`F7`) & `16` open acceptance checks verified live (`docs/REVISION_QA_CHECKLIST.md` & `docs/QA_MINIMAL_PLAN_CHECKLIST.md`).
- [x] Production (`https://www.hakumautocare.com`), Vercel preview (`https://hakumauto.vercel.app`), and live Supabase (`lybxhpzzqqyqswvuwpxv`) verified post-deploy with zero runtime errors.
- [x] Local workstation quota fallback (`FreeLLMAPI v0.16.55`, `freellmapi-start`, `claude-free`, `gemini-free`) installed, key-configured, and verified live without disturbing paid configs or Antigravity settings.
- [x] No secret values included in this handoff.

### 8B addendum — test run of 22 Dec 2026 (evening)
Evidence: `docs/qa/full-system-2026-12-22/` (`CHECKLIST.md` ticked only with evidence, `defects.md` D-001…D-015, `STATE.md`, `RERUN.md` = how to run it again and how to tell when a run is stuck). Done read-only on the main domain: 119 API/header/RLS probes (113 pass; D-005/006/007/008), 19 persona runs (slow-4G Android, iPhone, desktop, 1080p TV, 320 px, tablet; humanised typing, non-GET blocked) and a human-eye screenshot pass. System Playwright: 68/68 on 2 workers, 67/68 on 8 (cold dev-server flake, D-015). Still blocked until the owner answers D1–D5: every logged-in role, journey, POS, payroll, attendance and notification test. New findings to decide: D-014 (public TV board shows plates despite the "no plates" copy), D-007 (open Auth sign-up), D-005 (public staff list).

### 8B addendum 2 — per-role walk (23 Dec 2026)
All 12 roles (Owner, ASA, Branch Admin, Ops Lead, TL, Sales, Crew, Detailer, Marketing, Video, Investor, Customer) were walked one at a time on phone and desktop in the local harness: every page opened, every visible button clicked, screenshots saved and judged. Results: `docs/qa/full-system-2026-12-22/roles/SUMMARY.md` and `roles/<id>/FINDINGS.md`. Re-run: `RERUN.md` (per-role commands, stuck protocol; `npm run dev` on 4174 first; never run other heavy work against it).
**Fixed in the working tree, not committed, not deployed:** (1) the header **Account menu** (Settings / Sign out) crashed on open for Owner, Admin and Ops Lead because its label sat outside a menu group — `src/layouts/OperationsLayout.jsx`, regression `system-playwright/specs/account-menu.spec.js` (D-021, S2); (2) the **shop TV board is TV-only** (owner decision): non-landscape or narrower than 900 px goes to the customer queue — `src/lib/liveQueuePath.js`, `src/pages/PublicQueueTvPage.jsx`, `tests/shopTvScreenGate.test.js` (D-014).
New tooling: `system-playwright/specs/role-walk.spec.js`, `playwright.rolewalk.config.js`, `tests/validationMatrix.test.js`, `tests/statusTransitionModel.test.js`, CI workflow, bundle secret scan. Still blocked until D1–D5: live data per role, real clock-in, POS sale, Daily Sheet, payroll, notification delivery, account-creation paths, Joax Cuady / DB4135, real devices.

### 8B addendum 3 — admin consoles responsive (23 Dec 2026, local, not committed)
Owner, Assistant Super Admin and Branch Admin must work on phone and desktop. New contract test `system-playwright/specs/admin-responsive.spec.js` (3 roles × widths 320/360/390/430/768/1024/1280/1536 × 8 pages): was red 22 of 24, now green 24 of 24. Fixes: `src/styles/ops-daylight.css` (icon-only alerts chip to 560 px, header search icon steps aside to 420 px, title clamp), `src/layouts/OperationsLayout.jsx` (breadcrumb segments, named rail buttons), `src/lib/dateRangeLabel.js` + `BookingBoardPage.jsx` (friendly dates), `AuditLogPage.jsx` (labelled filters), `DataCenterPage.jsx` (named file input). Final full walks: Owner/ASA/Admin 45 of 45 pages, 0 FAIL on phone and desktop. **D-025 corrected:** the "Page crashed" rows were my own 420 s script limit, not the app. Judge screenshots: `docs/qa/full-system-2026-12-22/responsive/`.

### 8B addendum 4 — one full branch day, end to end in code (23 Dec 2026, local, not committed)
New `tests/fullDaySimulation.test.js` (25 checks) chains the real library seams for one Bacoor day: crew clock-in (present/late/absent/not clocked in) → Team Lead tickets → customer stepper, public queue, shop TV, SMS → ticket to POS → paid sales (cash, GCash, split, discount, refund, ceramic) → end-of-day sheet (expenses, salaries, cash advances, counted cash) → three roll-ups that must agree. All 25 pass. It does **not** touch the database, so it proves the rules, not the live wiring; the live journey (Joax Cuady / DB4135, real clock-in, Finance reading the same day) still needs staging (D1). New findings: D-028 (crew pool ignores ticket discount — owner decision), D-029 (dead legacy report mishandles split tender — delete), D-030 (verified-in-SQL notes).

### 8B addendum 5 — test runner and architecture review (23 Dec 2026, local, not committed)
`npm run verify` (scripts/verify.mjs; tiers fast / unit / ui / all; skips unchanged work; hard time limits) and `docs/qa/TEST-STRATEGY.md`. `npm run verify -- all` green: unit suite pass, responsive + account-menu 54 pass (7.4 min). Architecture review 2 appended to `docs/architecture-review.md` (R2-01…R2-12). Top finding: the 112 KB gzip charts chunk is preloaded on every page including the landing (R2-01, one-file fix in vite.config.js, not applied). Nothing in src/api/supabase was changed by the review.

### 8B addendum 6 — shop-day screens (23 Dec 2026, local, not committed)
Plain-language one-page flow: `docs/qa/full-system-2026-12-22/DAY-FLOW.md`. New scripted screens in `system-playwright/specs/whole-system.spec.js` (+ scenarios in `fixtures/app.js`): crew clock-in (3), customer tracker (3), Daily Sheet totals (1), approval hand-off (3), TV phone redirect (1; stale TV test fixed). `npm run verify -- flow` runs them. Owner decision D-031 (only the TL can send to payment; no fallback).

### 8C addendum 7 — customer notifications, edge money, finance on screen (23 Dec 2026, local, not committed)
Fixed locally: D-035 (muted customer silenced staff), D-036, D-037 (non-ASCII SMS), D-038 (Reports vs Sales average and count), D-039 (phone Alerts hidden under the visit card). Open: D-040 (owner decision), D-041 to D-047. New docs: `docs/qa/CUSTOMER-NOTIFICATIONS.md`, strategy section "Writing a new scenario". New tests: `customerNotificationsFlow`, `customerSmsContent`, `dayEdgeScenarios`, and the finance and customer-alert screens in `whole-system.spec.js`.
