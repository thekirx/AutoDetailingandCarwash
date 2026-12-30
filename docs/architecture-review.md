# Hakum Auto Care — Principal Architecture & Efficiency Review

**Date:** 2026-11-22 (Asia/Manila)  
**Scope:** Full-stack SPA/PWA frontend (`src/`), Vercel serverless gateways (`api/*.js`, `server/*.mjs`), Supabase Postgres + RLS (`supabase/migrations/*`), and live production routes (`https://www.hakumautocare.com`, `https://hakumauto.vercel.app`).

> **Update 31 Dec 2026:** a measured follow-up review (API region, text off the request path, module depth, frontend scan) is in [architecture-review-2026-12-31.md](./architecture-review-2026-12-31.md). This 22 Nov review below is unchanged.

---

## 1. Current Topology & Critical Data Flows

| Layer | Boundary & Mechanism | Source of Truth / Contract |
|---|---|---|
| **Public & Customer PWA** | React 19 + Vite 6 + Tailwind v4 SPA with Workbox SW + `57` pre-rendered SEO HTML shells + bot SSR (`api/seo.js`). | `src/App.jsx`, `src/lib/publicSeoCatalog.js`, `src/pages/CustomerMorePage.jsx`. |
| **Staff Operations Shell** | Role-gated `.command-daylight` sidebar (Command roles) & `.floor-daylight` mobile dock/rail (Floor roles) behind `OpsRoleGate` + `ProtectedRoute`. | `src/auth/permissions.js`, `src/layouts/OperationsLayout.jsx`, `src/lib/opsNavigationRegistry.js`. |
| **Serverless API Gateways** | Consolidated to `10` Vercel serverless files under `api/*.js` (Hobby-tier budget `<= 12`), routing `41` audited handlers onto `server/*.mjs` via `?operation=`. | `api/*.js`, `vercel.json`, `scripts/audit-api-auth.mjs`, `server/staffAuth.mjs`. |
| **Database & Realtime** | Supabase Postgres (`lybxhpzzqqyqswvuwpxv`), PostgREST RLS, RPCs (`complete_pos_sale`, `submit_shift_close`, `review_shift_close`, `get_public_shop_catalog`, `save_own_staff_phone`), and Supabase Realtime channels. | `supabase/migrations/*`. |
| **Notifications & SMS** | BusyBee BrandTxt `HAKUM` (`app.brandtxt.io`) strictly for Detailing, Services & Packages booking/queue status SMS; Web Push (`web-push` + VAPID) + In-App Inbox (`user_notifications`) for all operational/customer events. | `src/lib/notificationConfig.js`, `server/notificationConfigApi.mjs`, `server/notifyBooking.mjs`, `server/webPush.mjs`. |

### Critical Read/Write Flows Audited
1. **Customer Status SMS & Notification Config:** `Bookings/Queue Status -> notifyBookingStatus -> loadNotificationConfig (notification_config <-> sms_notifications timestamp arbitration) -> isEligibleStatusSmsBooking + isStatusSmsAllowedByConfig -> busybeeSendSms + sms_events + user_notifications + sendWebPushToUsers`.
2. **POS -> Daily Sheet -> Finance Approval:** `PosPage -> complete_pos_sale RPC -> daily_sales_summary -> DailySheetPanel -> submit_shift_close / review_shift_close -> finance_daily_pl`.
3. **User Preferences & RBAC:** `OperationsLayout` / `CustomerMorePage` -> `UserSettingsModal` -> `supabase.auth.updateUser` / `save_own_staff_phone` / `customer-portal` / `user_settings`.

---

## 2. Confirmed Findings & Remediations Implemented (2026-11-22)

### F-01 `[correctness]` `[High]` — `UserSettingsModal` exposed broken Cash Advances card to Super Admin & dead SMS toggle to Staff
- **Evidence:** In live Puppeteer audit, `BossMich` navigated `/operations/my-advances` -> redirected to `/operations/access-denied` (`canAccessMyAdvances` returns `false` for Super Admin/Ops Lead). `UserSettingsModal.jsx` checked `!isCustomer && profile?.id` instead of `canAccessMyAdvances(profile)`, rendering a broken link and firing an unused ledger query, while rendering a customer-only SMS toggle inside the ops staff modal.
- **Fix:** Gated Cash Advance ledger load & card on `canAccessMyAdvances(profile)` and gated `SMS notifications` toggle on `isCustomer`; also fixed missing `vehicle_type: 'medium'` on modal vehicle reset and locked customer birthday editing after first save.

### F-02 `[correctness]` `[High]` — `CustomerMorePage` exposed failing `"Send test text"` CTA & unlabeled switch
- **Evidence:** Under strict Detailing/Services/Packages status-SMS policy, `POST /api/lifecycle-sms` (`self_test`) always returns `skipped` (`status_sms_only`), causing customer `"Send test text"` clicks in `/account/more?tab=alerts` to show error toasts. Meanwhile, the Push switch in `PushToggle.jsx` (`layout="panel"`) rendered `<button role="switch">` without an accessible label.
- **Fix:** Removed `sendTestSms`, updated copy to accurately describe automatic booking/queue status SMS, added accessible `aria-label="Push alerts"` on `PushToggle`, and added missing Inbox controls (`Mark all read`, `Show all (N)` toggle).

### F-03 `[maintainability]` `[Medium]` — Native blocking `window.prompt` / `window.confirm` / `alert` calls across Floor & CMS workflows
- **Evidence:** Static scan detected 6 native browser modal calls (`QueueTicketEditor.jsx:339/347/360/562`, `TeamLeadQueuePage.jsx:184`, `ContentBlockEditor.jsx:432`, `financeData.js:713`) breaking mobile PWA ergonomics and visual consistency.
- **Fix:** Introduced shared accessible `src/components/ops/ReasonConfirmDialog.jsx` replacing all `window.prompt`/`window.confirm` flows, and replaced blocking `alert()` in `financeData.js` `printAsPdf` with safe async `sonner` toast feedback.

### F-04 `[correctness / maintainability]` `[Medium]` — Inconsistent Settings Pages, Archived-Staff Leak & Missing CRUD Buttons
- **Evidence:**
  - `PosSettingsPage.jsx` bypassed `OpsPageShell`, and `PosSettingsPanel.jsx` lacked controls to add/remove payment methods or expense kinds or reset defaults.
  - `DailySheetRulesPage.jsx` queried active Team Leads without `.eq('is_archived', false)`, lacked defaults reset/refresh, and lacked per-row saving feedback.
  - `TintFinderSettingsPage.jsx` used `select('*')` on `tint_finder_leads`, lacked Settings breadcrumbs/back navigation, toast feedback, and lead status/search filters.
  - `SettingsHubPage.jsx` omitted direct tiles to owner Notification Policy (`?tab=settings`), Attendance Rules, and System Data Center.
  - `BookingBoardPage.jsx` returned an alert `<section>` without an `<h1>` when unassigned/sales branch setup was incomplete.
- **Fix:** Remediated every gap above while preserving all existing RBAC boundaries (`canWritePosSettings`, `canEditFinanceBooks`, `isSuperAdmin`).

### F-05 `[maintainability]` `[Low]` — Large Multi-Concern Page Files (Tracked Backlog)
- **Measured Inventory:** Top files by LOC: `src/pages/OperationsPages.jsx` (2,886), `src/pages/PosPage.jsx` (2,396), `src/pages/BookingBoardPage.jsx` (2,132), `src/pages/NotificationsPage.jsx` (1,882). Remaining `.select('*')` occurrences (`27`) are predominantly single-row (`id = 1`) settings tables (`ops_pos_settings`, `compensation_settings`, `referral_program_settings`).
- **Recommendation (Deferred / Non-Blocking):** Split `OperationsPages.jsx` into per-route page modules (`OperationsDashboardPage`, `OperationsQueuePage`, `QueueTicketPage`, `NewQueueTicketPage`, `MyTasksPage`) during the next scheduled cleanup window so code-splitting isolates each floor chunk. Not executed opportunistically here because `OperationsPages.jsx` already passes bundle/runtime verification cleanly.

---

## 3. Risks, Migration Order & Rollback

- **Schema Risk:** Zero SQL DDL migrations required for these fixes — all server/client fixes operate on existing tables and RLS policies.
- **Rollback Plan:** Pure frontend/UI module edits in commit group; single `git revert <commit>` restores prior UI without schema or data side effects.
- **Acceptance Metrics Verified:**
  - `npm run lint` = `0` warnings/errors
  - `npm run audit:api-auth` = `41` handlers scanned, `0` unauthenticated/unscoped gaps
  - `npm test` = `100%` passing unit suite
  - `npm run check` & `npm run build` = clean exit `0`
  - Live Puppeteer sweep (`hakumauto.vercel.app` & `www.hakumautocare.com`) = `0` console errors, `0` page errors, `0` HTTP 5xx, `0px` horizontal overflow (`1440px` + `375px`).

---

# Review 2 — 23 Dec 2026 (read-only, local measurements, no production access)

Scope: redundant code and data, dead code, bundle cost, duplicate test layers, and the daily flow (attendance → queue → POS → Daily Sheet → Finance). Nothing was changed in `src/`, `api/` or `supabase/`; findings are recommendations. Production Supabase was not touched.

## R2.1 Topology as measured

| Area | Files | Lines | Note |
|---|---|---|---|
| `src/pages` | 135 | 65,166 | Largest: `PosPage` 3,192 · `OperationsPages` 2,972 · `BookingBoardPage` 2,323 · `NotificationsPage` 2,049 |
| `src/components` | 147 | 25,635 | |
| `src/lib` | 190 | 30,951 | domain rules (money, queue, payroll) live here and are well unit-tested |
| `src/queue` | 6 | 3,683 | `queueApi.js` 1,866 lines |
| `api/` + `server/` | 10 + many | 238 + — | `api/*.js` are thin gateways onto `server/*.mjs` via `?operation=` (Hobby limit ≤ 12 files) |
| `supabase/migrations` | 335 | 44,600 | 160 distinct functions, 103 RLS-enabled tables, 291 indexes |
| `tests` | 413 | 46,908 | 3,131 unit tests |
| `scripts` | 199 | 35,784 | 46 `e2e-*` scripts, most aimed at live Supabase |

Daily flow as built: `attendance (CrewAttendancePanels, attendanceGeo)` → `TeamLeadQueuePage / queueApi (ticket, crew, status)` → `send_queue_ticket_to_payment` → `PosPage + complete_pos_sale` → `DailySheetPanel + submit/review_daily_sheet` → posted `expenses` → `finance_daily_pl` → `FinancePage`. Rules are in pure functions (`dailySheet.js`, `posSale.js`, `payroll.js`, `queueLogic.js`), which is why the new `tests/fullDaySimulation.test.js` can prove the whole day without a database.

## R2.2 Findings (evidence in brackets)

| ID | Tag | Sev | Finding | Evidence |
|---|---|---|---|---|
| R2-01 | performance | **High** | **The 112 KB gzip charts chunk (recharts + d3 + redux) is preloaded on every page, including the public landing.** `index.html` modulepreloads `charts-*.js`, and the entry chunk imports from it. Cause: `manualChunks` in `vite.config.js` puts `recharts`/`d3-` in `charts`, and small shared modules used everywhere (`clsx`, `react-is`, `use-sync-external-store`, `tiny-invariant`) fell into that chunk, so the entry depends on it. Charts are only used by Finance, Floor money and POS Today. First-load JS gzip: index 98 + react 128 + supabase 55 + router 15 + icons 14 + ui 26 + **charts 112** = **448 KB** (+ CSS 99 KB). Charts alone are 25% of it. | build output; sourcemap of `charts-*.js` lists `clsx`, `react-is`, `redux`, `immer`; `index.html` preload list. **Fix not applied/not measured** |
| R2-02 | performance | Med | One 572 KB (99 KB gzip) stylesheet ships to every visitor, public and staff alike (20 CSS files exist but the entry loads the single `index-*.css`). Staff themes (`ops-daylight`, floor) are not split from the public site. | `dist` listing |
| R2-03 | performance | Med | 8 JPG/PNG images over 200 KB in the build (largest `ceramic-tesla-finish` 943 KB; three more at 460–540 KB); 90 image files, 8.8 MB total in `assets`. Could be WebP/AVIF at the same look. | `dist/assets` |
| R2-04 | maintainability | Med | **24 source files have no importer inside `src`.** 8 are referenced by nothing at all: `BeforeAfterSection.jsx` (130 lines), `LatestPostSection.jsx`, `EventsPreviewSection.jsx`, `scroll-area.jsx`, `NotificationSettingsPage.jsx`, and (test-only) `OpsErrorState`, `OpsSkeleton`, `publicInquiryClient`. 16 more are used only by tests/scripts (e.g. `auditFixtures.js` 656 lines, `detailingBookingSms.js`, `busybeeEgressPlan.js`, `friendReferral.js`). | script scanning import names across `src`, `api`, `scripts`, `tests` |
| R2-05 | maintainability | Med | **Six functions aggregate sales into totals:** `computeSheetTotals`/`summarizeSheetSales` (Daily Sheet, POS Today, Finance Sales), `rollupSales` (Finance reports), `aggregateSalesFinancials` and `aggregateDailySalesSummary` (queue API, floor board), `floorMoneyBreakdown` (floor panel), and the unused `buildBacoorDailyReport`. The first three agree to the peso in `fullDaySimulation`; `buildBacoorDailyReport` does not (misses split tender, D-029). Two live ones read a database view (`daily_sales_summary`) instead of recomputing, a fourth path to the same number. Risk is drift when a payment rule changes. | `tests/fullDaySimulation.test.js`, callers by grep |
| R2-06 | maintainability | Med | **No readable "current" definition of database functions.** `complete_pos_sale` is redefined in 16 migrations, `send_queue_ticket_to_payment` 11, `assert_pos_sale_integrity` and `daily_sheet_server_totals` 6 each, `run_payroll` 5. Behaviour is "whatever the last file said"; `schema.sql` at the repo root is dated 18 Jul and stale. Reviews of money RPCs need to read up to 16 files. 115 migrations landed in Aug and 72 in Oct. | `grep` over migrations; `schema.sql` mtime |
| R2-07 | cost / reliability | Med | 16 Supabase Realtime channels; **three open for anonymous public visitors** (`public-blogs-live`, `public-events-live`, `vehicle-catalog`). Each visitor on Blog/Events/booking holds a websocket against the project's concurrent-connection quota. Not measured under load. | `grep .channel(` |
| R2-08 | maintainability | Low | Three browser-test stacks overlap: Puppeteer `*.browser.test.js` (11), Puppeteer `scripts/e2e-*` (46, mostly live), and Playwright `system-playwright` (scripted backend). The live ones cannot be run safely while production is the only database. | file counts |
| R2-09 | maintainability | Low | Repo-root clutter: ~250 `tmp-*.txt` logs (git-ignored, on disk only), 19 tracked root `.md/.pdf/.csv` files, and several planning docs that repeat what `docs/` holds. | `ls`, `git ls-files` |
| R2-10 | correctness (owner decision) | Med | Crew wash pool is taken from line totals, so an approved ticket discount does not reduce crew pay (D-028). | `fullDaySimulation` |
| R2-11 | maintainability | Low | `finance_branch_summary` (SQL) and `buildBacoorDailyReport` are unused and mishandle split tender (D-029). | grep: no caller |
| R2-12 | maintainability | Low | 18 `select('*')` reads (mostly small config tables, plus `daily_sales_summary`); only 12 of 58 queries in `queueApi.js` use `limit`/`range`. Not shown to be slow; unmeasured. | grep |
| — | verified OK | — | Posted sheet expenses are dated to the sheet's business day; salary paid from GCash is stored as GCash; `finance_daily_pl` counts paid sales only (refunds drop out); polling is light (8 s customer queue, 2 s TV, 4 min PWA update). | SQL migrations 20261001090000, 20261126223000; `liveQueuePath.js`, `pwaUpdates.js` |

Not examined in this pass: N+1 query patterns and circular imports (no tool was run for either). Unused npm packages: a name search found only `tailwindcss`, `tw-animate-css` and two `@types/*` entries not imported from JS; they are used through CSS/tooling and were left alone. Query plans, profiler traces and p95 latencies were **not** collected: that needs the live or a staging database.

## R2.3 Target state and migration order (smallest change first)

1. **R2-01 charts out of the entry path** (1 batch, `vite.config.js` only). Give shared helpers their own small `vendor-common` chunk (`clsx`, `class-variance-authority`, `tailwind-merge`, `react-is`, `use-sync-external-store`, `tiny-invariant`) or route them to `react-vendor`, then rebuild. Acceptance: `index.html` no longer preloads `charts-*.js`; first-load JS gzip drops by about 110 KB; Finance still renders charts (run `verify ui`). Rollback: revert one file.
2. **R2-04 dead code** (1 batch, deletions): remove the 8 unreferenced files after one last grep; move the 16 test-only files under `tests/support/` or `scripts/`. Acceptance: `npm run verify -- unit` green, `npm run build` green.
3. **R2-11 / D-029 delete** `buildBacoorDailyReport` and the SQL view `finance_branch_summary` (the view needs owner approval before any migration).
4. **R2-06 current-definition snapshot**: a local script that prints the latest definition of each function from the migrations (read-only, no DB), plus a rule: a PR that redefines a money RPC updates `docs/db/current-money-functions.md`. Optional, later: squash migrations only with owner approval and a backup.
5. **R2-05 one money roll-up**: make `summarizeSheetSales` the single place a sale becomes totals and have `aggregateSalesFinancials`/`floorMoneyBreakdown` call it; keep `fullDaySimulation` as the guard. Do after 1–3.
6. **R2-02/03 assets**: split staff CSS from the public stylesheet; convert the 8 large JPGs to WebP.
7. **R2-07 realtime**: replace the three public channels with a 30–60 s refetch if connection counts approach the quota (measure first on staging).
8. **R2-08**: converge on Playwright with the scripted backend (now) and a staging database (later); retire Puppeteer live scripts once staging exists.

Risks: items 1 and 6 touch every page, so run `verify ui` and a walk for Owner and one public page. Items 2–3 are deletions: `git revert` restores them. No item needs a data change.

## R2.4 Acceptance metrics

- First-load JS gzip on `/`: **448 KB → ≤ 340 KB** (charts not preloaded).
- Source files with no importer: **24 → 0** (or documented as test support).
- Sales roll-up functions on live pages: **6 → 1 shared**, `fullDaySimulation` green.
- `npm run verify -- all` green; `npm run lint` exit 0.

## R2.5 Unverified, needs staging (D1)

Query plans and index use on `bookings`, `sales`, `daily_sheet_lines`; real Realtime connection counts; p95 latency of `complete_pos_sale`; the live ticket → POS → sheet → Finance journey for Joax Cuady / DB4135.
