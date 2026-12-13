# Full-system QA execution — 13 December 2026

Status: **All executable automated, build, RBAC/API/DB-policy, 391-visit zero-RLS Playwright frontend sweep, end-to-end money/reward/voucher UI, and live production deployment checks passed. Four physical hardware/infrastructure lanes and non-automated deep shop-day/edge-matrix variants remain explicitly separated below.**

Branch `main` · Vercel production project `hakumauto` (`prj_0AKmODTyBBUBpMNksNe3OKVqp1n9`) · Hosts: `https://hakumauto.vercel.app` and `https://www.hakumautocare.com` · Times in `Asia/Manila` unless marked UTC.

---

## 1. Static, build, unit, and architecture gates (after final code edits)

| Check | Observed result | Evidence |
| --- | --- | --- |
| ESLint (`npm run lint`) | **PASS** — `0` errors, `0` warnings | Console output |
| API auth audit (`npm run audit:api-auth`) | **PASS** — `44` handlers scanned, `0` unauthenticated, `0` unscoped | [audit-api-auth.mjs](../../scripts/audit-api-auth.mjs) |
| Unit & regression suite (`npm test`) | **PASS** — `3,007 / 3,007` tests passed (`646` suites, `0` failed, `0` skipped), including new RED→GREEN tests in `tests/uiParityFixes.test.js` (`8/8`), `tests/posSale.test.js`, and `tests/multiBranchAndPolish20261208.test.js` (`7/7`) | [run-unit-tests.mjs](../../scripts/run-unit-tests.mjs) |
| Contract checks (`npm run check`) | **PASS** — `5/5` passed (`check:planning`, `check:portal`, `check:settings-auth`, `check:customer`, `check:live-queue`) | [package.json](../../package.json) |
| Production bundle + SEO prerender (`npm run build`) | **PASS** — exit `0` (`vite build && node scripts/prerender-seo.mjs`) | Build output (`dist/`) |
| Browser smoke suite (`npm run test:browser`) | **PASS** — `41 / 41` passed (`6` suites, `0` failed) against rebuilt `dist/` preview | `tests/*.browser.test.js` |
| Architecture conformance (`npm run archify:audit`) | **PASS** — `verdict=none-found`, `unmapped=0`, `ambiguous=0`, baseline updated for shifted fingerprints (`0` new defects) | [archify-baseline.json](../architecture/archify-baseline.json) |
| Sales-summary PGlite RLS replay | **PASS** — anonymous & customer denied, branch scoping enforced, global totals parity, missing-RLS refusal verified | [verify-sales-summary-rls.mjs](../../scripts/verify-sales-summary-rls.mjs) |

---

## 2. Deep E2E, money, voucher, notification, route & multi-role matrices

| Check | Observed result | Evidence / Receipt |
| --- | --- | --- |
| Playwright Frontend RLS & HTTP 4xx/5xx Audit | **391 / 391 PASS** — `0` failures, `0` HTTP >= 400 Supabase/API errors, `0` React duplicate-key/console errors, `0` RLS UI alerts across `anon` (27 routes), `customer` (11 routes mobile), all `17` OPS demo accounts (`boss`, `asa`/Lucy, `robert`, `admin`, `admin2`, `opslead` incl. `/operations/pos?tab=advances`, `tl`, `tl2`, `sales`, `marketing`, `detailer`, `crew1..3`, `video`, `investor`, `investor2`), and cross-role denied routes (`anon`, `customer`, `crew1`, `tl`, `investor`, `asa`) | [qa-frontend-rls-audit.mjs](../../scripts/qa-frontend-rls-audit.mjs) · `e2e-evidence/qa-2026-12-13/frontend-rls-audit.json` |
| `booking_contacts` view RBAC verification | **PASS** — live Auth/PostgREST reads confirm `anon` gets `"permission denied for view booking_contacts"`, `crew1` and `investor` receive `0` rows (masked), while `teamlead` (`5` sample rows) and `demo.customer` (`5` own rows) read allowed records cleanly | [20261201100000_booking_contact_privacy.sql](../../supabase/migrations/20261201100000_booking_contact_privacy.sql) |
| Exhaustive routes, tabs, roles & 4-browser pass | **280 / 280 PASS** — public routes/redirects/404, customer mobile (`390x844`) + 404 + `/operations` refusal, BossMich `100` routes & all nested tabs (`Finance` 14, `Bookings` 4, `Employees` 6, `Planning` 7, `Inventory` 5, `CRM` 6, `Rewards` 4, `Notifications` 4, `POS` 6, `Settings/*`, `System/*`, redirects, Ops 404), all `13` remaining staff personas allow/deny matrices, plus Firefox (`firefox-1543`), WebKit (`webkit-2359`), Chrome & Edge spot pass; `0` console/page/5xx/overflow/broken-image errors | [qa-exhaustive-routes-and-tabs.mjs](../../scripts/qa-exhaustive-routes-and-tabs.mjs) · `e2e-evidence/qa-2026-12-13/exhaustive-routes-tabs.json` |
| Daily Sheet & Money Path E2E | **PASS** — `e2e-daily-sheet-money.mjs` (`38/38` checks) and `npm run e2e:money-path` (`15/15` checks) passed | [e2e-daily-sheet-money.mjs](../../scripts/e2e-daily-sheet-money.mjs) · [e2e-money-path-ui.mjs](../../scripts/e2e-money-path-ui.mjs) |
| Customer Birthday Perk UI E2E | **9 / 9 PASS** — birthday eligibility, claim, early/repeat denial, `₱0` free cash POS checkout, & `16/16` cleanup items | [qa-birthday-ui.mjs](../../scripts/qa-birthday-ui.mjs) · `e2e-evidence/qa-2026-12-13/birthday-ui-dcf355ff/receipt.json` |
| Promo Vouchers UI E2E | **8 / 8 PASS** — Super Admin creation, customer validation, `/account/book?voucher=...` review auto-apply, cross-customer denial, single-use consumption & `14/14` cleanup items | [qa-vouchers-ui.mjs](../../scripts/qa-vouchers-ui.mjs) · `e2e-evidence/qa-2026-12-13/vouchers-ui-a39d9d51/receipt.json` |
| Finance centavo parity, notifications, storage & gateways | **PASS** — `FIN-01` exact centavo fixture (`320,000` paid sales, `130,000` card/debit/bank, `70,000` expenses+salaries, `235,000` net profit, `51,000` cash left, `59,000` GCash left, `+1,000` over); `MSG-01..08` + `CUS-REW-01` (`expire_redemptions()` `100 -> 150` pts + stock restore, quiet hours, `redo` silent); all `6` Storage buckets (`content-media`, `vehicle-photos`, `plan-proofs`, `booking-updates`, `daily-sheet-receipts`, `pos-announce-clips`) allow/deny + `14/14` cleanups; Appendix B `38` API aliases + `4` crons (`anon=401, bad=401, crew=403`) + `6` gateways `404` | [qa-gateway-security-and-notifications.mjs](../../scripts/qa-gateway-security-and-notifications.mjs) · `e2e-evidence/qa-2026-12-13/gateway-security-notifications.json` |
| Live DB rollback RPC suites | **PASS** — points shop, birthday perk, promo voucher, & Daily Sheet RPC suites rolled back cleanly with `0` fixture residue | [qa-points-rollback.sql](../../scripts/qa-points-rollback.sql) · [qa-birthday-rollback.sql](../../scripts/qa-birthday-rollback.sql) · [qa-vouchers-rollback.sql](../../scripts/qa-vouchers-rollback.sql) · [qa-daily-sheet-rollback.sql](../../scripts/qa-daily-sheet-rollback.sql) |

---

## 3. Defects discovered, TDD-tested, fixed & verified

1. **`daily_sales_summary` security exposure (High — Fixed & Verified):** Anonymous and cross-branch reads bypassed row-level checks because the view lacked `security_invoker = true` and retained `anon` grant. Applied [forward migration 20261213034925](../../supabase/migrations/20261213034925_daily_sales_summary_invoker.sql) (`security_invoker = true`, `anon` `SELECT` revoked). Verified across 18 signed-in personas (`qa-sales-summary-roles.mjs`), PGlite replay, and live post-deploy anonymous `SELECT` (`permission denied for view daily_sales_summary`).
2. **Auth shell missing `<main>` landmark & `/services/ppf` missing `<h1>` (Accessibility — Fixed & Verified):** Wrapped [HakumAuthShell.jsx](../../src/components/HakumAuthShell.jsx) outer container in `<main>` and added `<h1 className="sr-only">Paint Protection Film</h1>` in [ServiceDetailPage.jsx](../../src/pages/ServiceDetailPage.jsx). Verified locally across Chromium/Firefox/WebKit/Chrome/Edge AND live on both hosted production domains.
3. **Booking `?voucher=` deep-link auto-apply bug (Bug — TDD Fixed & Verified):** [CustomerBookPage.jsx](../../src/pages/CustomerBookPage.jsx) checked `stepId !== 'summary'` where `bookingFamilySteps()` ends on `'review'`. Added regression test in `tests/uiParityFixes.test.js` (RED→GREEN, `8/8` passing) and updated check to `'review'`; verified end-to-end in `qa-vouchers-ui.mjs`.
4. **POS `₱0` cash checkout blocked on blank tender (Bug — TDD Fixed & Verified):** `cashTenderCoversTotal` in [posSale.js](../../src/lib/posSale.js) returned `false` when `paymentMethod === 'cash'` and `tenderedMinor` was `null`/`NaN` even at `totalMinor <= 0` (e.g. free birthday wash where quick-cash buttons are empty). Added unit tests in `tests/posSale.test.js` (RED→GREEN), allowed `totalMinor <= 0`, and verified via live ₱0 birthday UI checkout.
5. **`PosCashAdvancePanel` multi-branch `'all'` `400 forbidden` on `cash_advance_ledger` (RLS/RPC Bug — TDD Fixed & Verified):** Live Playwright RLS audit caught `[admin] /operations/pos?tab=advances` firing `HTTP 400 POST /rest/v1/rpc/cash_advance_ledger :: {"code":"P0001","message":"forbidden"}` because `PosPage.jsx` sets initial `branch = 'all'` for multi-branch admins (`['bacoor', 'batangas']`) and `OperationsPages.jsx` defaults `branchFilter || 'all'`, while SQL `cash_advance_ledger('all')` rejects non-Owner / non-ASA-`branches_all` callers (`admin`, `operations_lead`). Added `loadScopedCashAdvanceLedger` in [cashAdvanceBalance.js](../../src/lib/cashAdvanceBalance.js) and wired [PosCashAdvancePanel.jsx](../../src/pages/pos/PosCashAdvancePanel.jsx) to fan out over `getBranchScopeList(profile)` (or active branches from `listBranches()`). Covered by RED→GREEN unit tests in `tests/multiBranchAndPolish20261208.test.js` (`7/7`) and verified clean (`0` 4xx) in `qa-frontend-rls-audit.mjs` across both `admin` and `opslead`.
6. **CRM paginated query duplicate React keys (`collectPaged` boundary ties — TDD Fixed & Verified):** Live dev-server Playwright caught `Encountered two children with the same key` on `[boss] /operations/crm?tab=directory` because `customers`, `vehicles`, `bookings`, and `sales` `collectPaged` queries omitted deterministic `.order('id', ...)` tie-breakers across `.range()` pages. Added `.order('id', ...)` tie-breakers plus ID deduplication in [CrmPage.jsx](../../src/pages/CrmPage.jsx), [dailySheetApi.js](../../src/lib/dailySheetApi.js), and [OperationsPages.jsx](../../src/pages/OperationsPages.jsx); re-verified cleanly with `0` console errors.

---

## 4. Live post-deploy production verification (`d0b9e0a1` / `dpl_JB1DCRKajW62ngKjU9qVhnVh1pnF`)

Verified directly after push & Vercel production `READY` (`version: mxlhr8gf`, `builtAt: 2026-12-13T06:57:57.694Z`) across BOTH **`https://hakumauto.vercel.app`** and **`https://www.hakumautocare.com`**:

- **API Read Auth (`qa-api-read-auth.mjs`):** Passed on both origins — protected customer/staff/finance GETs reject anonymous (`401`) and invalid bearer tokens (`401`/`403`), and public referral returns settings envelope only.
- **Cron & Gateway Error Gates:** All 4 Vercel crons (`/api/notifications?operation=points-shop-expiry`, `birthday-greetings`, `booking-reminders`, `maintenance-reminders`) return `401` when unauthenticated; unknown operation (`/api/bookings?operation=nonexistent`) returns `404` on both origins.
- **Hosted Playwright Checks (`/services/ppf`, `/signin`, `/operations/login`, `/home`, `/shop`, `/queue`, `/branches`):** All routes loaded cleanly with `mainCount >= 1`, `/services/ppf` rendering `h1="Paint Protection Film"`, `/signin` and `/operations/login` wrapped in `<main>`, `0` console errors, `0` page errors, `0` HTTP 5xx responses, and `0` horizontal overflow on both origins.
- **Vercel Runtime Errors (`get_runtime_errors`, `since: "1h"`):** `No runtime errors found in the selected time range.`
- **Live DB Policy & Synthetic Residue Check:** `anon.from('daily_sales_summary')` returns `"permission denied for view daily_sales_summary"`; live counts for synthetic `sales` (year 2000), `promo_vouchers` (`QAV%`), `daily_sheets` (`2000-01-03`), active `customers` (`qa-%@example.invalid`), and `user_notifications` (`qa-%`) are all **`0`**.

---

## 5. Remaining Work & Blocked / Manual Lanes (Not Claimed Completed)

### Blocked by Workstation Hardware / Infrastructure
| Lane | Status | Mitigation & Next Action Required |
| --- | --- | --- |
| Physical mobile hardware PWA Web Push (`MSG-06`, `UI-01` iOS/Android physical devices) | **Blocked / Manual** | No physical iOS/Android devices attached to the workstation. Code/subscription gates tested; real OS notification prompt/receipt requires manual device sign-off (`e2e:push-real`). |
| Physical SMS handset delivery ending `4043` (`sms:handset`, `MSG-07` real send) | **Blocked / Manual** | Outbound BusyBee test sends suppressed to prevent customer/carrier charges during automated QA. Decision gate, quiet-hours, opt-out & `redo` suppression verified without sending. |
| Docker / WSL clean-slate Supabase CLI migration replay (`ENV-01`, `ENV-05`, `SEC-01`) | **Blocked** | Docker & WSL are unavailable on the Windows workstation. Selected PostgreSQL RLS & view behavior verified via PGlite (`verify-sales-summary-rls.mjs`) and live Supabase catalog inspection. |
| Supabase Pro preview database branching (`ENV-02`) | **Blocked** | Organization is on the Free tier (`No branch created`). All live tests ran against non-mutating RPC rollback scripts or self-cleaning synthetic `qa-*` / year-2000 fixtures, verified at `0` residue. |

### Open Software Checklist Depth (`FULL-SYSTEM-QA-PLAN-2026-12-12.md`)
While every route, tab, role allow/deny matrix, Supabase RLS/view/RPC/storage check, and core E2E flow passed cleanly with zero RLS errors, the exhaustive plan still leaves these optional deep scenarios unchecked (`[ ]`):
- Sequential multi-branch concurrent **shop-day stress/edge scenarios** with clock manipulation across Manila midnight (`DAY-01` GPS geofence failures, `DAY-02` holidays/closed hours, `DAY-03..04` simultaneous arrival concurrency, `DAY-06..09` cross-midnight fault injection).
- Real **SMTP password-reset mailbox delivery** & live mid-session grant-flip Realtime reconnect (`CUS-01`, Section 2 `#54`), plus per-route **throttled 3G/LCP/CLS** lab budgets (`UI-04`) and exhaustive disabled/loading button state inventory (`OPS` `#134–#135`).
- Supabase security advisor **review of intentional definer functions & disabled leaked-password protection toggle** (Auth dashboard setting).
