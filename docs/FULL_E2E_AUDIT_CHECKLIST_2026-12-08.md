# Hakum Auto Care — Full End-to-End, UI/Design, DB & Architecture Audit Checklist

- **Audit Date:** 2026-12-08 (`Asia/Manila`)
- **Verified Commits:** `62031dec` (Wave 1) → `a967365b` & `81c5c275` (Wave 2 security/deps/a11y/shop) → `d60848e8` & `2e88e261` (Wave 3 multi-user/multi-branch hardening, single dashboard `<h1>`, `/book` & `/queue` CLS, mobile QA switcher placement) (`main`, synced with `origin/main`)
- **Live Vercel Deployment:** `dpl_DV77UBPvtb67qdg9oQruA74Nr3Yd` (`READY`, `0` runtime errors)
- **Production Domain:** `https://www.hakumautocare.com`
- **Vercel Testing Link:** `https://hakumauto.vercel.app`
- **Live Supabase Project:** `lybxhpzzqqyqswvuwpxv` (`322` migrations applied through `20261206100000_qa_minimal_fixes`)
- **Methodology:** `/grill-me`, `/test-driven-development`, `/studio-e2e-tests`, `/break-ui`, `/design-taste-frontend`, `/improve-codebase-architecture`, `/find-bugs`, `/clean-code`, `/best-practices`, `/browser-testing-with-devtools`, `/graphify`, `/archify`.

---

## 1. Executive Honesty Summary

- **What passed cleanly:** Every automated engineering gate (`lint`, `audit:api-auth`, `3,001/3,001` unit tests, `41/41` local browser tests, `5/5` domain checks, `12/12` Archify specs, `0` production `npm audit --omit=dev` vulnerabilities, `0` Vercel runtime errors), full 3-environment link crawl (`43/43` HTTP `200` + `30/30` linked subpages clean on `localhost:5173`, `hakumauto.vercel.app`, and `www.hakumautocare.com`), full 11-role navigation walk (`129/129` routes, `0` backend 4xx/5xx), live Chrome DevTools audit across `17` public/customer/staff pages (`0` console errors/warnings, `0` 4xx/5xx, `0` duplicate IDs, `0` unlabeled controls, `1` `<h1>` per page, `0` broken images, all LCP `< 1.16s`), live multi-user/multi-branch isolation across all 34 active staff (`Crew Three` stale branch assignment synced to `batangas`), rolled-back live Daily Ops SQL lifecycle E2E, live DB RBAC refusal suite (`10/10`), live Daily Sheet money-path suite (`38/38`), all `18` auth accounts (`17` staff + `1` customer), and all `14/14` post-deploy dual-domain checks.
- **What we found and fixed with TDD (Wave 1 `62031dec` + Wave 2 `a967365b` & `81c5c275`):**
  1. **Floor-App Topbar Invisible `"Enable alerts"` Button (`HIGH` — A11y/Contrast across 6 staff roles):** On Team Lead, Crew, Detailer, Sales, Marketing, and Video Editor shells, `<PushToggle surface="light" />` inside the dark navy `.floor-topbar` collided with `.floor-daylight .floor-topbar button { color: #fff; }`, rendering white text (`rgb(255,255,255)`) on a white background (`rgb(255,255,255)`). Fixed in `src/components/PushToggle.jsx`, `src/layouts/OperationsLayout.jsx`, and `src/styles/ops-daylight.css` and verified live at `1280px` & `390px` (`rgb(255,255,255)` on `rgba(255,255,255,0.12)`).
  2. **Cookie Banner Overlapping Staff Login & Easy Login Chips (`MEDIUM` — UX/Click Interception):** `CookieConsent` rendered on `/operations/*`, intercepting clicks on `Sign in` and middle Easy Login chips on fresh/short viewports. Suppressed on internal `/operations/*` routes via `shouldSuppressCookieConsent()` in `src/lib/cookieConsent.js` + `src/components/CookieConsent.jsx`, while staying active on all public and customer pages.
  3. **Wrapped Desktop CTA Buttons on `/services/ceramic` (`MEDIUM` — `/design-taste-frontend`):** `.bredesign .bd-btn` lacked `white-space: nowrap`, wrapping `"KNOW MORE"` onto 2 lines (`68px` tall) at `1280px`. Fixed in `src/styles/bredesign.css` and verified `0` tall/wrapped CTAs live.
  4. **Vercel-Only Quick Role Switcher + Deepened `demoSignIn` Architecture (`FEATURE + REFACTOR`):** Consolidated duplicate host checks (`isTestOrVercelHost` → `isDemoSite`) and session adoption into `switchToDemoAccount()` in `src/lib/demoSignIn.js`, refactored `LoginPage.jsx` & `CustomerSignInPage.jsx` onto that single seam, and shipped `src/components/VercelQuickRoleSwitcher.jsx` (compact floating 18-account switcher strictly gated to `*.vercel.app` / `localhost`, guaranteed `0` DOM nodes & `404` API on `www.hakumautocare.com`). Raised z-layer to `z-[90]` so it stays directly clickable above `.cookie-consent` (`z-index: 80`) on `/signin` (verified live `btnClickable: true`).
  5. **Live DB Test Residue Cleanup (`HIGH` — DB Hygiene):** Deleted leaked `crudtest-tcj4db` (`is_public=true, is_active=false`, 0 linked bookings/sales/sheets) from `public.branches`, archived 6 orphaned `QAF745` (`QA F7 Live UI`) Dec-6 test rows, and hardened `scripts/test-ops-crud.mjs` `cleanupSmoke()` to delete `crudtest-%` branches automatically.
  6. **Server CORS Credentials, Body DoS Cap & Archived-Staff Auth Hardening (`HIGH` — `/find-bugs` & `/best-practices`, `a967365b`):**
     - `server/httpUtil.mjs`: Restricted `Access-Control-Allow-Credentials: true` strictly to trusted Hakum/Vercel/localhost origins (verified live: untrusted `https://evil.example.com` receives `acac=null`; `www.hakumautocare.com` & `hakumauto.vercel.app` receive `acac=true`), added `5MB` payload cap (`HTTP 413`) to `readJsonBody()`, and added expired-bucket pruning to `rateLimit()`.
     - `server/dataCenter.mjs`, `server/maintenanceSchedulesApi.mjs`, `server/referral.mjs`: Enforced `is_archived = false` on all remaining staff auth lookups (`dataCenter` now delegates to `requireActiveStaff` after an early `401` token check).
  7. **Production Dependency Vulnerability Elimination (`HIGH` — `/best-practices`, `a967365b`):** Moved build/CLI-only `shadcn` and `vite-plugin-pwa` from `dependencies` to `devDependencies` and ran non-breaking `npm audit fix`, reducing `npm audit --omit=dev` from `27` advisories (`2` critical, `10` high, `14` moderate, `1` low) to **`0` production vulnerabilities**.
  8. **Chrome DevTools Perf, A11y & `/shop` Visual Polish (`MEDIUM` — `/browser-testing-with-devtools`, `a967365b` + `81c5c275`):**
     - Reserved skeleton height on `src/pages/PublicShopPage.jsx` (`min-h-[540px]` + 6 skeleton cards), cutting live `/shop` CLS by **91%** (`0.874` → `0.075–0.079`, Green CWV).
     - Styled previously missing `.bd-blog-toolbar`, `.bd-blog-pills`, and `.bd-pill` / `.bd-pill.is-active` rules in `src/styles/bredesign.css` (caught via live `/shop` screenshot inspection; verified `display: flex; gap: 8px; padding: 0 16px` live).
     - Added `<main className="contents">` landmark to `src/pages/PublicQueuePage.jsx` (`hasMain: true` on `17/17` audited pages) and accessible `aria-label`s to `src/pages/KpiPage.jsx` filter triggers and custom date inputs (`unlabeledCount: 0` on `/operations/kpi`).
  9. **Multi-User / Multi-Branch Hardening & Final Frontend Polish (`HIGH` — `/fullstack-developer`, `d60848e8` & `2e88e261`):**
     - `server/provisionStaff.mjs`: Migrated `assertStaffManagerCaller` to `requireActiveStaff` (enforces `is_archived = false` and hydrates `branch_slugs`), exported `resolveManagerBranches` & `resolveScopedTargetBranch` so multi-branch Admins can provision and edit staff across ALL of their assigned branches (fail-closed `403` on out-of-scope branches/targets), and extended `staff_branch_assignments` sync on branch updates to include `detailer`, `video_editor`, and `investor`.
     - Live Supabase DB hygiene: Synced `Crew Three`'s stale `staff_branch_assignments` row (`bacoor` → `batangas` matching `staff_profiles.branch_slug`), eliminating cross-branch `pos_handoffs`/`bookings` leakage (verified `0` branch mismatches across all `34` active staff).
     - `src/pages/MyCashAdvancesPage.jsx`: Adopted `getBranchScopeList(profile)` so multi-branch staff see and choose between their assigned branches (`bacoor`, `batangas`) without hardcoded `'bacoor'` overrides, and pass `null` (not forbidden `'all'`) to `cash_advance_ledger` for non-owner multi-branch staff (verified live on `admin` & `admin2`).
     - `src/components/ops/OpsPageShell.jsx` & `src/pages/KpiPage.jsx`: Added `headingAs = 'h1'` (`KpiPage` renders `h2` when embedded inside `SuperAdminFloorBoard`), bringing all `17/17` audited pages to exactly `1` `<h1>`.
     - `src/pages/PublicUtilityPage.jsx` & `src/pages/PublicQueuePage.jsx`: Reserved loading heights for `.bk-opts` and `.lq-status-detail` / `.lq-meter`, cutting live `/book` CLS `0.506 → 0.070` (Green CWV) and `/queue/bacoor` CLS `0.329 → 0.118`.
     - `src/components/VercelQuickRoleSwitcher.jsx`: Positioned at `z-[60]` (below `.cookie-consent` `z-index: 80` so mobile `390px`/`393px` cookie buttons stay unobstructed, restoring `41/41` browser tests) and anchored at `top-[4.75rem] right-3` on `/signin` & `/signup` (verified `btnClickable: true` at `1280px` & `390px` with CookieConsent visible).
- **What remains honestly open (Non-blocking Operational / Scheduled Items):** See Section 7 below — nothing hidden, nothing glossed over.

---

## 2. Automated Quality, Security & Architecture Gates

| Check | Command / Target | Result | Evidence |
| --- | --- | --- | --- |
| ESLint | `npm run lint` | [x] PASS | `0` errors |
| API Auth Boundary Audit | `npm run audit:api-auth` | [x] PASS | `44/44` logical `/api/*` handlers authenticated, scoped, or intentionally public |
| Unit & Contract Test Suite | `npm test` | [x] PASS | `3,001 / 3,001` passed (`0` failed, `646` suites, incl. `6/6` `tests/e2eAuditFixes20261208.test.js`, `8/8` `tests/securityAndBestPractices20261208.test.js`, & `5/5` `tests/multiBranchAndPolish20261208.test.js`) |
| Production Dependency Audit | `npm audit --omit=dev` | [x] PASS | `0` runtime vulnerabilities (down from `27`; `4` moderate build-time-only advisories remain inside `vite-plugin-pwa -> workbox-build`) |
| Core Domain Invariant Checks | `npm run check` | [x] PASS | `5/5` (`planning`, `portal`, `settings-auth`, `customer`, `live-queue`) |
| Production Build + SEO Prerender | `npm run build` | [x] PASS | `60` static route HTML shells + `dist/sitemap.xml` + PWA precache (`533` entries) |
| Local Browser E2E Suite | `npm run test:browser` (`vite preview :4173`) | [x] PASS | `41 / 41` passed across `1440px`, `390px`, `320px` |
| Archify Architecture Audit | `npm run archify:audit` | [x] PASS | `12/12` specs valid, provenance verified, `verdict=none-found`, `unmapped=0`, `ambiguous=0`, `ARCHIFY_EXIT=0` |
| Graphify Code Graph | `graphify update .` | [x] PASS | `11,886` nodes, `35,930` edges, `672` communities synced |
| Live Chrome DevTools Audit | `17` pages across `www.hakumautocare.com` & `hakumauto.vercel.app` | [x] PASS | `0` console errors/warnings, `0` 4xx/5xx, `0` duplicate IDs, `0` unlabeled controls, `1` `<h1>` per page (`17/17`), `0` broken images, `hasMain=true` `17/17`, `/book` CLS `0.070`, `/queue/bacoor` CLS `0.118`, all LCP `< 1.16s` |
| Live CORS & Security Headers | `https://www.hakumautocare.com` + `/api/public-inquiry` | [x] PASS | `HSTS`, `CSP`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Robots-Tag: noindex`, `.js.map` `404`, untrusted CORS `acac=null` |
| Vercel Runtime Errors | `get_runtime_errors` (`7d` + post-deploy `1h`) | [x] PASS | `0` runtime errors |

---

## 3. Dual-Domain Verification (`hakumauto.vercel.app` vs `www.hakumautocare.com`)

| Check | Target | Result | Evidence |
| --- | --- | --- | --- |
| Easy Login API Lockdown on Main Domain | `POST https://www.hakumautocare.com/api/demo-login` (even with valid QA key) | [x] PASS | HTTP `404` |
| Easy Login Chips Hidden on Main Domain | `https://www.hakumautocare.com/operations/login` & `/signin` | [x] PASS | `0` chips rendered, forged `localStorage` key auto-scrubbed |
| Quick Role Switcher Absent on Main Domain | `/`, `/operations/login`, authenticated `/operations/dashboard` | [x] PASS | `0` DOM nodes (`[data-testid="vercel-quick-role-switcher"]`) |
| Fresh-Browser Staff Login on Main Domain | `https://www.hakumautocare.com/operations/login` (BossMich) | [x] PASS | `0` cookie banner obstruction → lands on `/operations/dashboard` |
| Easy Login Chips Active on Vercel Link | `https://hakumauto.vercel.app/operations/login` & `/signin` | [x] PASS | All `17` staff chips + `1` demo customer chip render & sign in (`18/18`) |
| Quick Role Switcher Active on Vercel Link | `https://hakumauto.vercel.app` | [x] PASS | Lists all `18` accounts; verified live 1-click hops: Login → Team Lead (`/operations/queue`) → Branch Admin (`/operations/pos`) → Crew 1 (`/operations/attendance`) → Demo Customer (`/account`) with `0` page errors |
| Static Brand, GSC & SEO Assets | `https://www.hakumautocare.com` (`10` assets) | [x] PASS | `200 OK` on favicons, manifest icons, `og-image.png`, `robots.txt`, `sitemap.xml`, `llms.txt`, Organization & AutomotiveBusiness JSON-LD |
| Sidebar Rail (`820px` + `1280px`) | `https://www.hakumautocare.com` (`e2e:sidebar-820`) | [x] PASS | `6` primary modules + `More` (`17` expanded links), `0` overflow/clipping |

---

## 4. All-Users, All-Pages & Daily Operations Workflow Matrix

| User Group / Role | Scope Verified | Result | Evidence |
| --- | --- | --- | --- |
| **Public Visitors** | `22` public routes (`/`, `/services`, `/services/ceramic`, `/shop`, `/tint-finder`, `/book`, `/queue`, `/queue/bacoor`, `/queue/bacoor/tv`, `/queue/batangas`, `/branches`, `/branches/bacoor`, `/branches/batangas`, `/partnerships`, `/refer`, `/contact`, `/complaints`, `/events`, `/blog`, `/terms`, `/privacy`, `/cookies`) at `1280px` & `390px` | [x] PASS | `43/43` checks `0` overflow, `0` page errors, `0` 4xx/5xx, `0` broken images, `0` `NaN`/`undefined`; `/services/ceramic` CTAs single-line |
| **Customer (`demo.customer`)** | `11` customer portal routes (`/account`, `queue`, `book`, `loyalty`, `referral`, `vouchers`, `cars`, `more`, `blog`, `events`, `visit`) at `1280px` & `390px` | [x] PASS | `22/22` checks `0` overflow, `0` page errors, `0` 4xx/5xx, `0` broken images |
| **Super Admin (`BossMich`)** | `35` ops routes + Daily Sheet approve/return/reopen + DB RBAC | [x] PASS | `35/35` routes green on Vercel; fresh-browser login verified on `www.hakumautocare.com`; Daily Sheet approval/reopen/void verified live |
| **Assistant Super Admin (`asa`, `robert`)** | `35` ops routes + Daily Sheet approve-after-reopen | [x] PASS | `35/35` routes green; ASA finance approval verified in `e2e:daily-sheet-money` |
| **Branch Admin (`admin`, `admin2`)** | `18` ops routes + POS + Daily Sheet draft/submit/resubmit + receipt upload + RLS refusals | [x] PASS | `18/18` routes green on both domains; other-branch writes, direct booking status edits, non-POS overrides, and sheet self-approval all refused by DB |
| **Operations Lead (`opslead`)** | `13` ops routes (incl. Employees hub & KPI) + POS sale refusal | [x] PASS | `13/13` routes green on both domains; DB refuses POS sale checkout for `opslead` |
| **Team Lead (`tl`, `tl2`)** | `4` floor routes (`/operations/queue`, `queue/new`, `attendance`, `bookings`) + topbar contrast + `/break-ui` worst-case data | [x] PASS | `4/4` routes green on both domains; `Enable alerts` contrast fixed (`1280px`/`390px`); `0` overflow at `320px` under worst-case data; sheet read/write refused by DB |
| **Crew (`crew1`–`crew3`)** | `4` floor routes (`attendance`, `my-tasks`, `planning?tab=forms`, `my-advances`) + price tamper refusal | [x] PASS | `4/4` routes green on both domains; topbar contrast fixed; DB RLS refuses booking price tamper |
| **Detailer (`detailer`)** | `4` floor routes (`bookings`, `attendance`, `my-tasks`, `my-advances`) + trigger price guard | [x] PASS | `4/4` routes green on both domains; topbar contrast fixed; DB trigger `42501` blocks price/service tamper |
| **Sales (`sales`)** | `5` routes (`bookings`, `queue`, `crm`, `planning`, `history`) + price tamper refusal | [x] PASS | `5/5` routes green; DB RLS refuses direct price tamper |
| **Marketing (`marketing`)** | `4` routes (`crm`, `bookings`, `planning`, `notifications`) + live CMS Studio draft/save/cleanup + price tamper refusal | [x] PASS | `4/4` routes green; CMS E2E passed on production; DB RLS refuses price tamper |
| **Video Editor (`video`)** | `2` routes (`planning?tab=calendar`, `my-tasks`) | [x] PASS | `2/2` routes green |
| **Investor (`investor`, `investor2`)** | `5` read-only routes (`finance`, `queue`, `bookings`, `pos`, `rewards?tab=vouchers`) | [x] PASS | `5/5` routes green on both domains |

---

## 5. `/break-ui` & `/design-taste-frontend` Stress-Test Report

### Part 1 — What Broke (and Status)

| # | Severity | Surface / Field | Root Cause | Status |
| --- | --- | --- | --- | --- |
| 1 | **Broken** | Floor-App topbar `"Enable alerts"` button (TL, Crew, Detailer, Sales, Marketing, Video) | `<PushToggle surface="light" />` + `PushToggle.jsx` ignoring `surface="dark"` + `.floor-daylight .floor-topbar button { color: #fff; }` produced white text on white background | **Fixed & Verified Live (`62031dec`)** |
| 2 | **Broken** | `/operations/login` submit & Easy Login chips on short/fresh viewports | Public `CookieConsent` banner overlapped bottom of auth form on `/operations/*` | **Fixed & Verified Live (`62031dec`)** |
| 3 | **Ugly** | `/services/ceramic` `"KNOW MORE"` CTA button at `1280px` | `.bredesign .bd-btn` lacked `white-space: nowrap`, wrapping to `68px` height | **Fixed & Verified Live (`62031dec`)** |
| 4 | **Broken** | `/tint-finder` `.tf-back` button at `320px` (caught during pre-ship test) | Initial `VercelQuickRoleSwitcher` `bottom-20` offset overlapped Back button on short `320px` screen | **Fixed before push (`41/41` browser tests green)** |

### Part 2 — What Held Up Under Worst-Case Stress Testing

- **Zero horizontal overflow (`0px`)** across `1280px`, `820px`, `390px`, AND `320px` on every tested Public, Customer, Boss, Admin, TL, Crew, Detailer, OpsLead, and Investor screen.
- **Worst-case `/break-ui` catalog data injected into TL Queue (`/operations/queue`) at `1280px`, `390px`, `320px`:**
  - `Aleksandra Wiśniewska-Kowalczyk` (long hyphenated + diacritics), `bartholomew.fitzgerald@northwind-industries-holdings.example.com` (unbreakable email), `₱12,345,678.90` (extreme currency), `Christopher Alexander Montgomery III`, `Đặng Thị Ngọc Hân`, `🦊 Fox`, `J` (1-letter name), `null` phone/plate/model/notes, and `<script>alert(1)</script> &amp; **bold**` all rendered with `0px` overflow, `0` XSS execution, `0` squished SVG icons, `0` `NaN`/`undefined`, and `0` broken plurals.

---

## 6. Database Integrity & `/improve-codebase-architecture` Summary

### Live Supabase DB Checks (`lybxhpzzqqyqswvuwpxv`)
- [x] **RLS Enabled on All Public Tables:** `0` tables with RLS disabled.
- [x] **`SECURITY DEFINER` `search_path` Hardening:** `0` functions missing `search_path`.
- [x] **Sales Line-Item & Subtotal Reconciliation:** `0` mismatches across `7,384` `sales` rows (`7,321` paid).
- [x] **Pending Transactions on Completed/Cancelled Bookings:** `0`.
- [x] **Duplicate Same-Visit Detailing Bookings:** `0`.
- [x] **All 18 Demo Accounts Active & Provisioned:** `0` missing/inactive.
- [x] **Leaked Test Branch Cleanup:** `crudtest-tcj4db` deleted (`5` clean branches remain: `bacoor`, `batangas`, `dasmarinas`, `hq`, `imus`); `6` leftover `QAF745` test rows archived.
- [x] **Live Daily Sheet Money-Path E2E (`e2e:daily-sheet-money`):** `38/38` passed (including retired `run_payroll` / `submit_shift_close` / `review_shift_close` refusal and clean sandbox wipe).
- [x] **Live DB RBAC Refusals (`e2e:db-refusals`):** `10/10` passed.

### Architecture Deepening Report (`/improve-codebase-architecture`)
- Visual HTML report written to `%TEMP%\architecture-review-2026-12-08.html`.
- **Candidate 1 (Executed Today):** Deepened `src/lib/demoSignIn.js` (`switchToDemoAccount` + single `isDemoSite` host guard) serving `LoginPage`, `CustomerSignInPage`, and `VercelQuickRoleSwitcher`.
- **Candidates 2–4 (Prioritized Backlog):**
  - **Candidate 2 (`Strong`):** Deepen `PosPage.jsx` (3,175 LOC, 16 of last 60 commits) cart transitions behind a pure `reducePosCounter` controller module.
  - **Candidate 3 (`Strong`):** Split `OperationsPages.jsx` (2,969 LOC, 6 routes) into domain-aligned route modules (`FloorDashboard`, `FloorQueue`, `NewCarIntake`, `CrewTasks`).
  - **Candidate 4 (`Worth exploring`):** Separate `queueApi.js` (1,832 LOC, 12 commits) into `queueRead`, `queueLifecycle`, and `queueIntake` adapters.

---

## 7. Honest Open / Residual Operational Items (Not Bugs in Code)

1. **Historical Stranded `pos_handoffs` (`6` rows, `₱11,157.50` across `2026-09-29`, `2026-11-27`, `2026-11-30`, `2026-12-03`):** Intentionally NOT rung up or auto-deleted per `BUG-061` provenance guard (includes `ZZQ1002`/`ZZQ1003` QA fixture rows and `2026-09-29` placeholder test rows). Owner decision required before bulk-voiding historical test rows.
2. **Historical Daily Sheet Deltas (`14 / 611` approved sheets on seeded dates like `2026-08-08` & `2026-10-11`):** Pre-cutoff historical seeded rows kept immutable per audit policy; live Daily Sheet math verified `38/38`.
3. **Historical `transactions.status = 'pending'` (`4` rows from July 2026):** Non-recurring migration residue (`sales` is the source of truth; no report reads `transactions`).
4. **Staff Web Push Device Opt-In (`3 / 34` active staff enrolled):** Endpoint and worker work; remaining `31` staff devices require per-device manual `"Enable alerts"` opt-in (now visually fixed on all floor roles!).
5. **Infrastructure / Owner Guardrails (Unchanged from `HANDOFF.md` Section 8):**
   - Provision a dedicated Supabase staging branch/project separate from `lybxhpzzqqyqswvuwpxv`.
   - Configure custom SMTP in Supabase Auth Dashboard (`smtp_host` unset) + HIBP leaked-password toggle (Pro+).
   - Turn off `DEMO_LOGIN_ENABLED` before onboarding real live customer production data.
