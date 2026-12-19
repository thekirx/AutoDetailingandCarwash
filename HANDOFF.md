# Hakum Auto Care — Complete Engineering, Operations & Client Handoff

**Current UAT checkpoint — 19 December 2026:** Source review started at `main` / `b5d260e1` and includes the local floor/POS fixes documented in the [production floor checklist](docs/qa/PRODUCTION-FLOOR-POS-FIX-CHECKLIST.md), the [Team Lead queue checklist](docs/qa/TL-QUEUE-UAT-CHECKLIST-2026-12-18.md), and the [14 December UAT recheck](docs/qa/UAT-RECHECK-2026-12-14.md). The December 8 verification/deployment metadata below is historical. The database already includes security migration `20261213034925`, operational fixture-cleanup entry `20261213035404`, and the POS add-on migration; the 19 December pre-push check applied no database changes.

**Last Verified:** 2026-12-08 (`Asia/Manila`)  
**Repository:** `https://github.com/thekirx/AutoDetailingandCarwash.git` (`main`, `2e88e261`)  
**Live Deployment:** `https://www.hakumautocare.com` on Vercel (`main`, `dpl_DV77UBPvtb67qdg9oQruA74Nr3Yd`, full 3-environment E2E + multi-user/multi-branch isolation + `/break-ui` + `/design-taste-frontend` + `/find-bugs` + `/best-practices` + Chrome DevTools + DB audit verified live)  
**Database Baseline:** Supabase migrations applied through `20261206100000` (`qa_minimal_fixes`, `322` migrations)  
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
  - `5 16 * * *` → `/api/notifications?operation=birthday-greetings`
  - `0 0 * * *` → `/api/notifications?operation=booking-reminders`
  - `15 0 * * *` → `/api/notifications?operation=maintenance-reminders`

### Environment Variable Surface (Names Only — Never Commit Secrets)
Defined in [`.env.example`](.env.example):
- **Client (`VITE_*`):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`, `VITE_SITE_URL`, plus local-only `VITE_DEMO_PASSWORD_*` for `vite dev` / QA scripts (**never** set `VITE_DEMO_PASSWORD_*` on production Vercel; Easy Login chips and the floating `VercelQuickRoleSwitcher` render only on `localhost` / `*.vercel.app` via the deepened `switchToDemoAccount` seam in `src/lib/demoSignIn.js` and return `404` / `0` DOM nodes on `www.hakumautocare.com`).
- **Server-only (`/api/*`):** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, `BUSYBEE_API_BASE_URL` (`https://app.brandtxt.io`), `BUSYBEE_API_KEY`, `BUSYBEE_CLIENT_ID`, `BUSYBEE_SENDER_ID` (`HAKUM`), `OWNER_SMS_PHONE`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `GEMINI_API_KEY`, `GEMINI_TTS_MODEL`, `GEMINI_TTS_VOICE`, `RESEND_API_KEY`, `RESEND_FROM`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_TTS_MODEL`, `PUBLIC_SITE_URL`, `CRON_SECRET`, `DEMO_LOGIN_ENABLED`, `INDEXNOW_KEY`.
- **QA Automation Env:** `DEMO_LOGIN_KEY` in local `.env` matches `DEMO_LOGIN_KEY_SHA256` on Vercel (`scripts/e2e-live-mutations.mjs` reads `process.env.DEMO_LOGIN_KEY` with zero hardcoded repo default).

---

## 6. Verification & QA Evidence

> Live DB (`20261206100000_qa_minimal_fixes.sql`, `322` migrations) and Vercel production (`https://www.hakumautocare.com`, `0` runtime errors) verified cleanly across local, Archify, rolled-back live SQL, and live production Playwright suites below.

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
| **Turn off demo login before real data** | Owner | Demo login stays on while the app is being finished. Before real customer data is added, turn off demo login, replace the key and end demo sessions. |
| **External SEO & Business Profile Links** | Owner / Marketing | Verify Google Search Console & Bing Webmaster Tools point to `https://www.hakumautocare.com/sitemap.xml` and Google Business Profiles link to `/branches/batangas` and `/branches/bacoor`. |
| **Staff Device Web Push Enrollment (`BUG-062`)** | Branch Admins / TLs / ASA | `public/push-sw.js` and `/operations/notifications` are live; floor devices still need per-device **"Enable alerts"** opt-in. |
| **Supabase Auth SMTP & HIBP Protection** | Owner | Configure custom SMTP in Supabase Auth Dashboard (`smtp_host` unset) so password resets land reliably; HIBP leaked-password toggle requires Supabase Pro+. |
| **FreeLLMAPI Provider Keys (Workstation)** | Developer | Add Google AI Studio / Groq / Cerebras free keys under `http://127.0.0.1:31415` → **Keys** for fast fallback throughput in `claude-free` / `gemini-free`. |

### Troubleshooting Quick Triage
- **Windows Shell Rule:** Always run commands in PowerShell using `; if ($LASTEXITCODE -eq 0) { ... }` instead of `&&` (Windows PowerShell 5.1 stops on `&&`).
- **Design Token CI Failure (`tests/designTokenConsistency.test.js`):** Do not introduce raw hex literals into JSX components — reuse existing design tokens / CSS classes.
- **Migration Contract CI Failure (`tests/guardedMigrationContract.test.js`):** New SQL migrations altering functions/tables must include idempotent guards (`to_regclass` / `to_regprocedure` or explicit `EXEMPTED` entry only for trivial trigger patches), use `SET search_path`, and must never run against production without owner consent.
- **API Auth Contract Failure (`audit:api-auth` / `apiRouteContract.test.js`):** Any new route under `/api/*` must update `vercel.json` rewrites and enforce `requireActiveStaff` / `resolveActiveStaff` unless explicitly added to the audited public list.
- **Rollback Strategy:**
  - **Frontend / Serverless API:** Instant Vercel rollback via dashboard (`hakum-auto-cares-projects/hakumauto`) to previous `READY` deployment (e.g., `dpl_6yWmoxa1Cn21g8tKfU1nuPovdm2d`), or `git revert <sha> && git push origin main`.
  - **Database:** Supabase does not auto-revert migrations; author a forward fix migration via `npx supabase migration new <name>` and apply via `npx supabase db push` after verifying against local/staging rules.
- **FreeLLMAPI Starts as Node Instead of GUI Inside Antigravity Terminal:** Caused by inherited `ELECTRON_RUN_AS_NODE=1`. Always start via `freellmapi-start`, `claude-free`, or `gemini-free` (which clear `ELECTRON_RUN_AS_NODE` cleanly for the spawned Electron process).

---

## 9. Handoff Acceptance Checklist
- [x] Architecture, domain seams (`Queue` vs `Bookings`), APIs (`10` gateways / `44` handlers), and DB triggers/policies documented accurately (`20261206100000_qa_minimal_fixes` live on Supabase + verified on Vercel).
- [x] All `33` client revision items + `Hakum_QA_Minimal` findings (`F1`–`F7`) & `16` open acceptance checks verified live (`docs/REVISION_QA_CHECKLIST.md` & `docs/QA_MINIMAL_PLAN_CHECKLIST.md`).
- [x] Production (`https://www.hakumautocare.com`), Vercel preview (`https://hakumauto.vercel.app`), and live Supabase (`lybxhpzzqqyqswvuwpxv`) verified post-deploy with zero runtime errors.
- [x] Local workstation quota fallback (`FreeLLMAPI v0.16.55`, `freellmapi-start`, `claude-free`, `gemini-free`) installed, key-configured, and verified live without disturbing paid configs or Antigravity settings.
- [x] No secret values included in this handoff.
