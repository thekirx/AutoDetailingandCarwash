# Project Status

## Pre-push UAT recheck — 19 December 2026

Queue and POS fixes are documented in the [production floor checklist](docs/qa/PRODUCTION-FLOOR-POS-FIX-CHECKLIST.md) and [Team Lead UAT checklist](docs/qa/TL-QUEUE-UAT-CHECKLIST-2026-12-18.md). Pre-push verification passed: 3,015/3,015 unit tests, 41/41 built-preview browser tests, lint, repository contracts, production build, Archify validation, and the 10-viewport Team Lead responsive matrix. Queue journey evidence uses synthetic responses. Real owner UAT for queue/POS payment, points pickup, and voucher use remains open; no live ticket or payment was submitted.

## Current UAT review — 14 December 2026

Reviewed Antigrav's latest commits through `b5d260e1` and resumed unfinished acceptance work on the current checkout. See [current UAT findings and evidence](docs/qa/UAT-RECHECK-2026-12-14.md). Fresh verification: 3,012 unit tests, 41 browser tests, 180 five-browser route checks, 130 viewports, 14 measured vitals cases, and all four interactive UAT lanes pass. Local fixes address cash-advance error reporting and all-branches POS pickup scope; the runner now proves customer ownership and bounds cleanup. This remains UAT; no production readiness or new deployment is claimed.

## QA execution update — 13 December 2026

Full-system QA is in progress on `main`. Current receipts and remaining workflow/device gates are in [the execution record](docs/qa/FULL-SYSTEM-QA-RESULTS-2026-12-13.md). Unit regression: 3,004 passed; existing browser suite: 41 passed; role navigation smoke: 52/52 passed. Five-browser route smoke: 180/180 passed across desktop/mobile widths, including the auth landmark and PPF H1 fixes. Points, birthday, promo-voucher and Daily Sheet RPC checks passed in rolled-back transactions. The financial-summary exposure is fixed live by migration `20261213034925`; 18 signed-in personas match their own scoped sales and anonymous access is denied. These results do not establish completion of the full checklist.

**Last Updated:** 2026-11-22 (Asia/Manila) — VAPID / In-App / Web-Android-iOS Push Verification Console & Inbox Fanout Fix  
**Overall Status:** Local & preview verification pass (`2772/2772` tests across `619` suites, `41` API handlers audited). Delivered full VAPID keypair diagnostics, role-targeted `user_notifications` In-App Inbox fanout (`server/pushApi.mjs`), platform-filtered Web Push dispatch (`web` / `android` / `ios`, `server/webPush.mjs`), and Super Admin test buttons for In-App Alerts, Web Browser, Mobile Android, Mobile iOS, and All Platforms (`NotificationSettingsPanel.jsx`). **Action Required for Live Production Push:** Configure `VAPID_PUBLIC_KEY`, `VITE_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` on Vercel (`hakum-auto-cares-projects/hakumauto`) and redeploy (`www.hakumautocare.com` currently returns `vapid_configured: false` until those env vars are added in Vercel). For full AI/engineering onboarding see [`HANDOFF.md`](HANDOFF.md) and [`docs/architecture-review.md`](docs/architecture-review.md).

## Executive Summary (2026-11-22 Latest — VAPID, In-App & Web/Android/iOS Test Console)

- **Push & In-App Reliability (`src/lib/pushPlatform.js`, `server/webPush.mjs`, `server/pushApi.mjs`, `server/notificationDiagnostics.mjs`, `server/notificationConfigApi.mjs`, `src/pages/notifications/NotificationSettingsPanel.jsx`):** Added VAPID server/client health checks, Web/Android/iOS platform classification and test dispatches, `test_in_app` real-time verification, role-target inbox persistence in `pushApi.mjs`, and explicit platform test buttons in Notification Settings (`2772/2772` passing across `619` suites).

## Executive Summary (2026-11-22 — UI/UX Consistency, Settings Completeness & Architecture Review)

- **Settings, RBAC & Accessibility Completeness (`UserSettingsModal.jsx`, `CustomerMorePage.jsx`, `PushToggle.jsx`, `SettingsHubPage.jsx`, `PosSettingsPage.jsx`, `PosSettingsPanel.jsx`, `DailySheetRulesPage.jsx`, `TintFinderSettingsPage.jsx`, `SmsPage.jsx`):** Fixed Super Admin Cash Advance gate + dead staff SMS toggle in `UserSettingsModal`, removed broken `"Send test text"` from customer Alerts + added Inbox `Mark all read`/`Show all`, labeled `PushToggle` switch, added POS payment/expense CRUD + defaults reset, filtered archived Team Leads out of `DailySheetRulesPage`, and added status/search filters + navigation consistency across all `/operations/settings/*` pages.
- **Modal Consistency & Architecture Review (`ReasonConfirmDialog.jsx`, `QueueTicketEditor.jsx`, `TeamLeadQueuePage.jsx`, `ContentBlockEditor.jsx`, `financeData.js`, `BookingBoardPage.jsx`, `docs/architecture-review.md`):** Eliminated all `window.prompt`/`window.confirm`/`alert` dialogs in favor of accessible modals/toasts, added `<h1>` to `BookingBoardPage` branch-setup fallback, added regression coverage in `tests/uiConsistencyAndSettingsFixes.test.js` (`2770/2770` passing across `619` suites), and recorded principal topology/recommendations in `docs/architecture-review.md`.

## Executive Summary (2026-11-22 — Super Admin Notification Settings & Channel Policy Hub)

- **Full Frontend & Backend Notification Configuration (`src/lib/notificationConfig.js`, `server/notificationConfigApi.mjs`, `server/notificationDiagnostics.mjs`, `src/pages/notifications/NotificationSettingsPanel.jsx`, `src/pages/NotificationsPage.jsx`):** Delivered unified `Settings` tab on `/operations/notifications` (`BossMich` full read/write/test; `assistant_super_admin` read-only) backing `app_settings.notification_config` via `/api/notification-config` (`GET`/`PUT`/`PATCH`/`POST` with `audit_logs` tracking and `sms_notifications` timestamp arbitration).
- **End-to-End Runtime Channel Enforcement (`server/notifyBooking.mjs`, `server/webPush.mjs`, `server/bookingReminders.mjs`, `server/rateVisitReminders.mjs`, `server/maintenanceReminders.mjs`, `server/birthdayGreetings.mjs`):** All live SMS & scheduled Push pipelines honor global SMS/Push switches, `sms_scopes` (`detailing`, `service`, `package`), `sms_statuses` (`pending`..`photos_ready`), automation flags, and Manila (UTC+8) quiet hours, while diagnostics surface Push enrollment counts by role, self-device Push tests, Status SMS verification tests, manual cron triggers, and masked `sms_events` history (`2766/2766` unit tests across `618` suites, `41` API auth checks).

## Executive Summary (2026-11-22 — Vercel BusyBee Provisioning, Super Admin Balance UI & SMS Security Verification)

- **Vercel Environment Provisioning & Live Redeploy (`hakum-auto-cares-projects` / `hakumauto`)**: Added `BUSYBEE_API_KEY`, `BUSYBEE_CLIENT_ID`, `BUSYBEE_SENDER_ID`, and `BUSYBEE_API_BASE_URL` cleanly via Vercel MCP across `production` and `preview` and verified live `/api/busybee` balance + `403` POST guard.
- **Super Admin Balance UI, Template Lock & Server Auth Consolidation (`NotificationsPage.jsx`, `SmsPage.jsx`, `busybeeHealth.js`, `notificationTemplates.js`, `notificationTemplatesApi.mjs`, `NotificationTemplatesPanel.jsx`, `notifyBookingApi.mjs`, `notificationBroadcastApi.mjs`, `busybeeRelayHandler.mjs`)**: Surfaced formatted BusyBee Peso balance to Super Admin across Notifications and CRM SMS, locked non-booking templates (`birthday`, `lifecycle`, `reminder`, `custom`) to `push`, migrated remaining notification APIs onto `resolveActiveStaff` (`is_active = true, is_archived = false`), and hardened relay secret comparison to `timingSafeEqual`.

## Executive Summary (2026-11-21 Latest — Customer Status-Only SMS & BrandTxt No-Whitelist Fix)

- **Strict Customer Status-Updates-Only SMS Policy (`.cursor/rules/sms-policy.mdc`, `server/notifyBooking.mjs`, `server/busybee.mjs`, `server/busybeeApi.mjs`, `server/bookingReminders.mjs`, `server/paintMaintenanceNotify.mjs`, `server/bookingReschedule.mjs`, `server/birthdayGreetings.mjs`, `server/lifecycleSms.mjs`, `server/broadcastAudience.mjs`, `server/notificationBroadcastApi.mjs`, `server/notificationSettingsApi.mjs`, `src/pages/SmsPage.jsx`, `src/pages/NotificationsPage.jsx`)**: Enforced `isEligibleStatusSmsBooking` in `notifyBooking.mjs` so BusyBee SMS fires exclusively for Detailing, Services, and Packages booking/queue status transitions; locked Broadcasts, Reminders, Reschedule Acks, Birthdays, Lifecycle alerts, and `/api/busybee` POST (`403`) to Push + In-App Inbox only; updated `busybeeBalance()` to `GET /api/v2/Balance` (scrubbing secrets on error), stored the `HAKUM` credentials in gitignored `.env`, and marked BrandTxt IP whitelisting removed (`BUG-002` closed; `src/lib/busybeeEgressPlan.js`).

## Executive Summary (2026-11-21 — Auth Domain & Parity Hardening + Live Dual-Domain Verification)

- **Client Archived-Staff Auth Parity & Domain-Locked Easy Login Coverage (`src/pages/LoginPage.jsx`, `src/auth/AuthProvider.jsx`, `tests/serverStaffAuthConsolidation.test.js`, `tests/demoLoginQaKey.test.js`)**: Aligned client `staff_profiles` login & session hydration queries with `server/staffAuth.mjs` by adding `.eq('is_archived', false)` alongside `.eq('is_active', true)`; expanded host-matrix tests locking Easy Login ON for `*.vercel.app` / `localhost` and hidden (`0` chips + `404` `/api/demo-login`) for `hakumautocare.com`, `www.hakumautocare.com`, `ops.hakumautocare.com`, and arbitrary domains; verified both live domains via HTTP + Puppeteer (`hakumauto.vercel.app` Easy Login enabled/`200`, `www.hakumautocare.com` hidden/`404`, `/shop`, `/terms`, `/branches/batangas/car-wash`, `/queue/batangas`, `/sitemap.xml` `53` URLs, `/llms.txt`, and Googlebot SSR `200`).
- **Live Supabase Auth Domain Configuration (`lybxhpzzqqyqswvuwpxv`)**: Updated Supabase Auth `site_url` from the legacy preview URL to `https://www.hakumautocare.com` and expanded `uri_allow_list` to permit `https://www.hakumautocare.com/**`, `https://hakumautocare.com/**`, `https://hakumauto.vercel.app/**`, preview URLs, and `http://localhost:5173/**` (custom SMTP + Pro+ HIBP remain external dashboard/plan settings).

## Executive Summary (2026-11-21 — Staff Auth Deepening, Live `/shop` Funnel & Browser Verification)

- **Centralized Server Staff Auth (`server/staffAuth.mjs`, `server/staffBirthdayGreetings.mjs`, `tests/serverStaffAuthConsolidation.test.js`)**: Added `resolveActiveStaff` enforcing `is_active = true` AND `is_archived = false`; eliminated all duplicated inline `staff_profiles` auth queries across `15` additional server handlers (all `18` auth-checking server API modules now delegate to `server/staffAuth.mjs`).
- **Live `/shop` Catalog, Reservation Funnel, Legal Fix & Live DB Polish (`20261121190000_public_shop_catalog_and_data_polish.sql`, `PublicShopPage.jsx`, `publicInquiry.mjs`, `LegalPages.jsx`, `bredesign.css`)**: Added `get_public_shop_catalog()` RPC (`17` live merch/coffee items), cleaned `contact_inquiries` stale anon policy, replaced placeholder descriptions across all products (`0` left), set `bacoor`/`batangas` Google Review links, fixed `/customer/loyalty` -> `/account/loyalty`, wired `shop_inquiry` modal + `branchDirections({ slug, ... })` fix, and verified cleanly via `npm run test:browser` (`41/41`) + Puppeteer.

## Executive Summary (2026-11-21 Full-Stack Finish & Security Pass)

- **Live Supabase Hardening & RPC Migration (`20261121180000_security_advisor_cleanup_and_grants.sql`, `src/lib/homeStats.js`, `src/lib/usePublicQueueCounts.js`, `src/pages/PublicQueuePage.jsx`, `src/pages/PublicQueueTvPage.jsx`, `scripts/e2e-readiness.mjs`)**: Applied `20261120200000` + `20261121180000` live; replaced the `4` `SECURITY DEFINER` views with narrow RPCs (`get_public_home_stats`, `get_public_queue_counts`, `get_public_queue_floor`, `get_public_queue_numbers`), split `notification_templates_staff_write`, and revoked excessive `anon` & `authenticated` DDL/DML grants (`0` view/RLS advisor errors).
- **Zero-PII Unauthenticated Lookup & Auth Hardening (`server/customerAuthLookup.mjs`, `server/customerAuthPublic.mjs`, `src/pages/CustomerSignInPage.jsx`, `server/customerHistoryApi.mjs`, `server/publicBook.mjs`)**: Removed plaintext `login_email` & `prefill` PII from `/api/customer-auth-lookup`; enforced `is_archived = false` in `customerHistoryApi.mjs` and PH mobile length checks in `publicBook.mjs`.
- **Public Completeness, Legal, Blogs & Bundle Optimization (`PublicShopPage.jsx`, `PartnershipsPage.jsx`, `LegalPages.jsx`, `BlogPage.jsx`, `publicSeoCatalog.js`, `seoLocalGuides.js`, `scripts/prerender-seo.mjs`, `server/seoApi.mjs`, `vite.config.js`)**: Shipped `/shop` + `.bd-shop-*` styles + footer link, `BdPageHero` on `/partnerships`, updated `/terms`, `/privacy`, `/cookies` to `November 21, 2026` with jump TOC & `noindex,follow` shells, added Dasmariñas blog filter + `2` guides synced into live `public.blogs` (`11` published posts), wired `src/lib/publicSeoCatalog.js` across SSR/client/prerender consumers, and split `router`/`ui-vendor`/`csv` chunks (`index-*.js` reduced from `520.51 kB` to `383.10 kB`, `57` prerendered HTML shells, `53` `sitemap.xml` URLs).

## Executive Summary (2026-11-21 Earlier — Full SEO / AI Visibility Audit & Notifications Hub CRUD)

- **SEO & AI Visibility Audit Remediation (`vercel.json`, `api/seo.js`, `server/seoApi.mjs`, `scripts/prerender-seo.mjs`, `localBranchPages.js`, `seoLocalGuides.js`, `BlogPostPage.jsx`, `PublicPageMeta.jsx`, `index.html`, `public/llms.txt`, `public/sitemap.xml`, `docs/seo-ai-visibility.md`)**: Expanded to all `5` cities × `5` services (`25` localized pages) + 14-service catalog + `6` certified brands; fixed Vercel `"cleanUrls": true` + `"/index"` SPA fallback 404 bug & invalid `X-Robots-Tag` wildcard; added `/` & `/branches` bot SSR endpoints while keeping `10/12` Vercel Hobby functions; expanded search/AI/audit bot user-agents; separated concise `120–160` char meta descriptions from `401–835` char blog `ai_summary` copy across all `53` `dist/` HTML files (`<= 75` char decoded titles, `0` outliers).
- **Notifications Hub Full CRUD & Live Simulator (`NotificationsPage.jsx`, `NotificationTemplatesPanel.jsx`, `NotificationSimulatorPreview.jsx`, `notificationTemplatesApi.mjs`, `notificationTemplatesDb.mjs`, `20261120200000_custom_notification_templates.sql`)**: Full create/edit/reset/delete backend + UI CRUD for Templates, Reminders, and Broadcasts with live mobile Push + BusyBee SMS simulator (`40` API handlers verified).
- **Verification**: `npm run lint` (`0`), `npm run audit:api-auth` (`40/40`), `npm run check` (`ok`), `npm test` (`2745/2745` across `613` suites), `npm run build` (`52` static HTML shells, `488` SW precache entries, `51` `sitemap.xml` URLs).

## Executive Summary (2026-11-19 — Local & Detailing SEO Architecture + GSC Indexing Fixes)

- **Branch × Service Local Intent Matrix (`localBranchPages.js`, `BranchServicePage.jsx`, `BranchCityPage.jsx`, `ServiceDetailPage.jsx`, `seoLocalGuides.js`, `SiteFooter.jsx`)**: Shipped `/branches/dasmarinas` + `best-car-wash-detailing-dasmarinas` guide alongside Bacoor, Batangas City, Imus, and Cavite; added `8` dedicated `/branches/{bacoor|batangas}/{car-wash|ceramic-coating|ppf|window-tint}` pages targeting `"car wash bacoor"`, `"car wash batangas"`, `"ceramic coating bacoor"`, `"ppf bacoor near me"`, etc., with studio-specific copy, live queue status, starting prices, verified Google reviews, Maps CID/Waze links, and `Service` + `AutoWash` + `FAQPage` + `BreadcrumbList` JSON-LD.
- **GSC Crawl Hygiene & Enriched SSR Shells (`scripts/prerender-seo.mjs`, `server/seoApi.mjs`, `PublicPageMeta.jsx`, `ComplaintsPage.jsx`, `vercel.json`, `public/sitemap.xml`, `public/llms.txt`)**: Expanded all `35` static HTML shells with rich headings/FAQs/links (fixing thin-shell `"Crawled - currently not indexed"`), added `dist/home.html` (`canonical: /`, `noindex,nofollow`) eliminating live `/home` `404`, set `/complaints` `noindex,nofollow`, added `308` redirects for `/packages` & `/booking`, and excluded low-value utility/legal pages from `sitemap.xml`.

## Executive Summary (2026-11-19 — Live Supabase Optimization & Hardening)

- **Applied Migrations & Live Verification (`20261118170000`, `20261119120000`, `20261119140000`, `tests/guardedMigrationContract.test.js`)**: Applied multi-month scale indexes and WordPress blog taxonomy/SEO/scheduling schema (`26` `public.blogs` columns) to live Supabase; shipped and applied `20261119140000_db_scale_cleanup_and_trigger_hardening.sql` dropping duplicate `public.bookings_schedule_idx`, locking down `log_queue_status_change()` trigger grants, consolidating all `12` multiple-permissive `SELECT` policy sets, dropping stale `blogs_select_anon`, initplan-wrapping `blogs_select_authenticated`, and refreshing `ANALYZE` statistics. Note: Supabase Auth HIBP leaked-password toggle returned `402 entitlement_required` on the current Free plan (Pro+ required).

## Executive Summary (2026-11-19 Latest — Technical SEO Suite & WordPress-Style Blog CMS)

- **Technical SEO & Dynamic Crawler Endpoints (`api/seo.js`, `server/seoApi.mjs`, `vercel.json`, `index.html`, `public/robots.txt`, `public/llms.txt`, `public/sitemap.xml`, `scripts/prerender-seo.mjs`, `src/lib/pageMeta.js`, `ServiceDetailPage.jsx`, `NotFoundPage.jsx`)**: Dynamic DB-backed `/sitemap.xml`, `/rss.xml` (`/feed.xml`), `public/llms.txt`, selective AI search crawler policy in `robots.txt` + `Content-Signal` + HSTS + `X-Robots-Tag` headers, crawler UA HTML metadata rewrites for `/blog/:slug` & `/events/:slug`, `hreflang` (`en-PH`/`x-default`), `og:type="article"` + `article:*` tags, `WebSite` `SearchAction`, `Service` + `BreadcrumbList` + `FAQPage` JSON-LD, `noindex` on `/403` & `/404`, optional `INDEXNOW_KEY` publish ping, and `24` static prerendered HTML shells.
- **WordPress-Style Hybrid Block Editor & Blog Experience (`ContentBlockEditor.jsx`, `ContentStudioModal.jsx`, `ContentBlockRenderer.jsx`, `InlineRichText.jsx`, `contentBlocks.js`, `contentAnalyzer.js`, `BlogPage.jsx`, `BlogPostPage.jsx`, `BlogArticlePreview.jsx`, `supabase/migrations/20261119120000_wordpress_blog_seo_and_scheduling.sql`)**: True block & gallery drag-and-drop reordering, canvas photo drop/paste, XSS-safe rich text (`Bold`/`Italic`/`Code`/Hakum internal SEO links), `/` block quick-switcher, 4 one-click Article Format Templates, Tags/Category/Sort/Pagination/RSS on `/blog`, Reading Progress + Table of Contents + Author E-E-A-T Card + Prev/Next + dynamic Related Posts on `/blog/:slug`, scheduled publishing (`published_at <= now()` RLS gating), and live On-Page SEO & AI Readiness scorer (`0–100`).

## Executive Summary (2026-11-18 — Multi-Month Scale Optimization, June 2025 – Nov 2026 Seed Architecture & Sidebar/Board Unification)

- **June 2025 – November 2026 Full-System Seed Applied & Complete Live Workflows Verified (`scripts/seed/fullTimelinePlan.mjs`, `scripts/seed-full-timeline.mjs`, `scripts/seed-complete-workflows.mjs`, `scripts/seed/wipe-full-timeline.sql`, `financeData.js`, `salesSummary.js`, `financeDrilldown.js`, `FinancePage.jsx`, `FinancePLTab.jsx`, `FinanceHomeTab.jsx`, `FinanceReportsTab.jsx`, `MonthlyPayrollPage.jsx`)**: Populated live Supabase across all 18 months (`2025-06` .. `2026-11`), all 12 roles, and **Today (`2026-11-18`)** live attendance/queue/detailing workflows with zero-centavo reconciliation (`₱12,658,175.00` paid income, `₱11,785,244.09` posted expenses, `+₱872,930.91` net profit across `2025` & `2026`, `672` daily sheets, `468` semi-monthly payslips, `7` vendors, `10` complaints, `15` merch & `11` voucher redemptions, `50` stock movements, `Demo Customer` Deluxe tier & active booking); added `Last 12 months`, `Last year`, and `All time` presets (`All years` in Payroll History); paged `finance_customer_retention`; added deterministic OFFSET pagination tiebreakers; narrowed `financeDrilldown.js` at the DB layer (`!inner`); and verified live in headless Chromium across BossMich, Admin, Team Lead, Detailer, Crew, Ops Lead, Video Editor, Marketing, Investor, and Customer roles (`0` console/page/HTTP errors).
- **Multi-Month Query, Pagination & Index Hardening (`MonthlyPayrollPage.jsx`, `FinancePage.jsx`, `dailySheetApi.js`, `ReferralRank.jsx`, `CrmPage.jsx`, `SuperAdminFloorBoard.jsx`, `server/notificationBroadcastApi.mjs`, `server/webPush.mjs`, `supabase/migrations/20261118170000_multi_month_scale_indexes.sql`)**:
  - Fixed `MonthlyPayrollPage.jsx` `loadHistory` so filtering by month when `historyYear === 'all'` filters safely without sending `"all-MM-01"` to Postgres, and paged `payslips` via `collectPaged`.
  - Paged `daily_sales_summary`, `finance_daily_pl`, and `finance_daily_line_kind` (current and prior comparison windows) in `FinancePage.jsx`, date-bounded `listSheets` in `dailySheetApi.js`, `ReferralRank.jsx`, and `CrmPage.jsx` (`customer_memberships`) via `collectPaged` so 12–18 month windows never truncate at PostgREST's 1,000-row cap; paged and chunked customer/vehicle broadcast queries in `server/notificationBroadcastApi.mjs` and `server/webPush.mjs`; fixed `SuperAdminFloorBoard.jsx` JSX entity parsing for `graphify`; and added guarded index migration `20261118170000_multi_month_scale_indexes.sql`.
- **June 2025 – November 2026 Full-System Seed Plan & CLI (`scripts/seed/fullTimelinePlan.mjs`, `scripts/seed-full-timeline.mjs`, `scripts/seed/wipe-full-timeline.sql`, `docs/qa/FULL-TIMELINE-SEED.md`, `tests/fullTimelineSeedPlan.test.js`)**: Deterministic 18-month (`2025-06` .. `2026-11`), tag-isolated (`[seed:jun2025-nov2026]`), zero-SMS seed plan and CLI covering all 12 roles and every operational, POS, Daily Sheet, Office Payroll, CRM, Rewards, Inventory, and Planner table.
- **Deep Architecture & Sidebar/Search Cohesion (`opsNavigationRegistry.js`, `permissions.js`, `authRedirect.js`, `OperationsLayout.jsx`, `CommandMenu.jsx`, `smartSearchCatalog.js`, `server/smartSearchApi.mjs`, `InventoryPage.jsx`, `CarsCatalogPage.jsx`, `ServicesManagePage.jsx`, `FinancePage.jsx`, `SystemHubPage.jsx`, `SettingsHubPage.jsx`, `App.jsx`, `ops-daylight.css`)**:
  - Concentrated route keys, URL query normalization, active/breadcrumb matching, and Smart Search `?q=` deep-link builders into `src/lib/opsNavigationRegistry.js`, eliminating client/server drift across 5 modules and fixing legacy links in `server/smartSearchApi.mjs`.
  - Extended RBAC-filtered expandable sidebar accordions with auto-single expand behavior to **`Catalog & Inventory`** (incorporating **`Vehicle List`** for Super Admin + unified **`Services & detailing`** `?scope=all|bay|detailing`), **`Financials`** (`Overview & Books`, `Monthly salaries`, `Approvals`, `Reports`), **`Employees`**, **`Customers`**, and **`Rewards`**; aligned `Operations Lead` to **`System & Data`** (`/operations/system`, Audit log only); removed the duplicate Referral card from `SettingsHubPage.jsx`; and upgraded `CommandMenu.jsx` with curated Quick Jumps on empty open, `/` hotkey, 30s query cache, `<mark>` highlights, merged keyword indexing, and `?q=` pre-filtering across destination pages.
- **Carwash Board & Detailing Board Visual Consistency (`OperationsPages.jsx`, `OpsPageShell.jsx`, `styles.css`, `queueBookingsResponsive.test.js`)**: Unified `Carwash Board` (`/operations/queue`) with `Detailing Board` (`/operations/bookings`) — shared header search/shadcn Branch `<Select>` bar, `Live board` indicator (`self-start sm:self-end`), `.bk-board-toolbar` (`Show empty`, `Grid | Columns`, `Refresh` pill), `.bk-status-strip` stage chips, responsive `Grid` default layout, calm hairline `.floor-lane` cards, and `BookingStageTicket`-identical ticket cards (`bk-card-plate-tag`, status stripe, meta row, Investor-safe footer price + `Open →`).
- **Server Auth & Customer Lifecycle Hardening (`server/staffAuth.mjs`, `server/customerAdminApi.mjs`, `server/vehicleTransferApi.mjs`, `server/smartSearchApi.mjs`, `tests/customerAdminCrud.test.js`)**: Extracted shared `requireActiveStaff` (`is_active = true` AND `is_archived = false`), enforced `400` PH mobile (`09XXXXXXXXX`) and email validation, propagated Supabase Auth `updateUserById`/`deleteUser` failures before DB mutation (tolerating legacy `404` Auth misses), and verified checked child-table deletes (`vehicle_maintenance_schedules`, etc.) prior to `customers.delete()`.
- **Verification**: `npm run lint` (`0`), `npm test` (`2721/2721` across `609` suites, `0` fail, `0` skipped), `npm run check`, `npm run audit:api-auth` (`39` handlers scanned, `0` issues), `npm run build` (`485` SW precache entries, `23` static SEO shells), `npm run test:browser` (`41/41` across `6` suites), and live Chromium verification comparing `/operations/queue` and `/operations/bookings` at `1440px`, `768px`, and `320px` (`0` overflow px, `0` console/page/HTTP `>=400` errors).

## Executive Summary (2026-11-17 — Universal Staff Smart Search & RBAC)

- **Smart Search Endpoint & Destinations (`server/smartSearchApi.mjs`, `api/staff.js`, `src/lib/smartSearchCatalog.js`)**: Registered `GET /api/staff?operation=smart-search` with JWT + active non-archived staff lookup, PostgREST delimiter sanitization, live-schema-verified Postgres queries across Bookings, Customers, Vehicles, Planner/Assigned Tasks (`visible_roles`), Form Results (`filterSubmissionsByBranchScope`), Services, Products, Staff, Vouchers, and Branches, plus `buildSmartSearchDestinations` across all 11 staff roles.
- **UI Placement, `cmdk`, Bookings Cards, Planner Board, Vouchers, Unified Customer/Rewards/Employees Hubs, Responsive Layout & Push SW Bootstrap (`CommandMenu.jsx`, `BookingBoardPage.jsx`, `PlanningBoardPage.jsx`, `RewardsPage.jsx`, `EmployeesHubPage.jsx`, `PeopleManagePage.jsx`, `AttendancePage.jsx`, `CrewAttendancePanels.jsx`, `attendanceApi.js`, `adminApi.js`, `VouchersPage.jsx`, `MembershipsPage.jsx`, `MerchShopPage.jsx`, `CrmPage.jsx`, `VehicleTransferPanel.jsx`, `CustomerProfileDialog.jsx`, `server/customerAdminApi.mjs`, `server/provisionCustomer.mjs`, `permissions.js`, `authRedirect.js`, `App.jsx`, `smartSearchCatalog.js`, `promoVoucher.js`, `src/styles/planning-board.css`, `src/styles/vouchers.css`, `src/styles/crm-hub.css`, `src/styles/employees-hub.css`, `src/styles.css`, `OperationsLayout.jsx`, `ops-daylight.css`, `PosPage.jsx`, `push.js`)**: Fixed missing `<Command shouldFilter={false}>` provider, mounted `<CommandMenu />` in both shells with Daylight sidebar & upper-right triggers, fixed `ensurePushServiceWorker`, redesigned **Detailing Schedule Board & Cards**, **Planner Board**, and **Operations Vouchers**, consolidated **Customer Users Hub (`/operations/crm`)** (all-user search incl. plates/cars/tiers, full customer & vehicle CRUD + Auth-synced update/archive/restore/delete, Transfer Car, Inquiries, Smart Groups, Insights, SMS), consolidated **Unified Rewards & Loyalty Hub (`/operations/rewards`)** (`Memberships & Loyalty`, `Vouchers`, `Sellables for Points`, `Referrals & Bonuses`), consolidated **Unified Employees & Attendance Hub (`/operations/employees`)** (`Time clock`, `Attendance`, `Register`, `Employee list`, `RBAC & roles`, `Settings`) removing redundant `RBAC Delegation` & duplicate attendance scans + optimizing Supabase queries (`select(*)` removal, parallel `fetchAttendanceMatrix`), and hardened tablet (`768px–1024px`) & phone (`320px–430px` + landscape) layouts.
- **Verification**: `npm run lint` (`0`), `npm test` (`2704/2704`, `0` fail, `0` skipped), `npm run check`, `npm run audit:api-auth`, `npm run build` (`23` static SEO shells, `484` SW precache entries), `npm run test:browser` (`41/41`), live `vite preview` Puppeteer verification of `/operations/rewards`, and live `vite preview` Puppeteer verification of `/operations/employees` (`BossMich`, `Branch Admin`, `Crew`, `1440px`/`768px`/`320px`, redirects, `0` HTTP `>=400` / console / page errors).

## Executive Summary (2026-11-16 Latest — Notifications, BusyBee SMS Limits, Broadcasts & Live DB Optimization)

- **Settings Hub & System Copy (`SettingsHubPage.jsx`, `NotificationTemplatesPanel.jsx`, `notificationTemplates.js`, `notificationTemplatesApi.mjs`, `notifyOpsEvent.mjs`)**: Added Settings tile -> `/operations/notifications?tab=templates`; added ops system events (`ops.*`) to editable templates; added trigger/route linkage display, live token preview, Reset-to-default (`DELETE`), and strict HTTP `400` Push (`65`/`200`) & BusyBee SMS (`160` default GSM-7, UCS-2 70-char detection, opt-in `306` multi-part) validation.
- **Custom Push, Announcements & Audience CRUD (`NotificationsPage.jsx`, `server/broadcastAudience.mjs`, `server/notificationBroadcastApi.mjs`)**: Added `customers | employees | both` targeting, role/branch filters for active staff, Marketing `403` employee restriction, zero-SMS policy for employees (In-App Inbox + Web Push only), accurate BusyBee `ok === false` failure accounting + concurrency-4 batching, and full `GET/POST/PATCH/DELETE` broadcast management.
- **Secured SMS Templates CRUD (`server/smsTemplatesApi.mjs`, `SmsPage.jsx`, `api/notifications.js`)**: Routed `sms_templates` CRUD through `/api/notifications?operation=sms-templates` with BusyBee validation + Edit/Delete controls; added Push/SMS title-limit HTTP `400` rejection in `server/notificationSettingsApi.mjs`.
- **Live Supabase Migrations & DB Optimization Applied**: Applied & registered `20261116120000_retire_events_rsvp_and_detailing_form_sync.sql`, `20261116180000_notifications_sms_audience_and_limits.sql`, and guarded `20261116190000_db_backend_rls_and_index_optimization.sql` (dropped `8` strictly redundant prefix B-tree indexes, scoped `notification_broadcasts` RLS by role/audience, and eliminated redundant permissive `SELECT` evaluation on `promo_vouchers`).

## Executive Summary (2026-11-16 Finish Pass — Push Delivery, Deep Links, Dev Shell & Verification)

- **Push & Realtime Notifications (`BUG-095`)**: Added unified `deliverUserNotifications` + live `staff_profiles`/`staff_branch_assignments`/`customers` role targeting (`server/webPush.mjs`), removed `user_metadata?.role` fallback (`server/pushApi.mjs`), wrote inbox rows on broadcasts and paint-maintenance reminders, made mobile `PushToggle` visible with iOS/iPadOS Home Screen instructions, bounded SW readiness wait (`readyRegistrationWithTimeout(3500)`), and wired `HAKUM_NAV` SPA navigation (`public/push-sw.js`, `src/main.jsx`, `InAppNotificationListener.jsx`).
- **Deep-Link & Form Results Routing (`BUG-096`)**: Preserved query params across staff & customer logins (`authRedirect.js`, `LoginPage.jsx`, `CustomerSignInPage.jsx`), mapped 7 missing staff routes, routed `review`/`complaint` + `/operations/reviews` to `/operations/forms/results` (`notifyRouting.js`, `notifyOpsForm.mjs`, `customerPortal.mjs`), and added ISO date validation in `server/provisionStaff.mjs`.
- **Root SEO Fallback & Dev SW Fix (`BUG-097`)**: Moved root `<main>` SEO fallback into `<noscript>` (`index.html`), stripped `<noscript>` from prerendered shells (`scripts/prerender-seo.mjs`), disabled `devOptions` Workbox caching (`vite.config.js`), and cleared stale dev `/sw.js` registrations (`src/main.jsx`) so `localhost:5173` always boots React cleanly.
- **Form Results Tabs, Events RSVP Retirement & Detailing Placeholder Sync (`BUG-098`)**: Exposed `Form Results` inside Planner Board (`?tab=results`) and Inquiries (`Form Results`), retired `Events RSVP` (`410 Gone` + migration `20261116120000_retire_events_rsvp_and_detailing_form_sync.sql`), routed `detailing` submissions through `server/publicOpsForm.mjs` directly into `public.bookings` `pending` (`Booking Placeholder`), and mirrored Detailing Schedule lanes + `/operations/bookings` links across `FormResultsBoardPage.jsx` and `PlanningFormsSmartPanel.jsx`.
- **Verification**: `npm run lint` (`0`), `npm test` (`2656/2656`), `npm run check`, `npm run audit:api-auth`, `npm run build`, `npm run test:browser` (`41/41`), `e2e-push-and-redirect-ui.mjs` (`8/8`), `e2e-ui-forms.mjs` (`11/11`), `e2e:ui-p0` (`9/9`), `e2e:ui-money` (`5/5`), `check:sheet-ui` (`60/60`), `e2e:responsive` (`fail=0 conditional=0`), `e2e:daily-sheet-money` (`38/38`), `e2e-push-notifications.mjs` (`ok: true`).
- **Docs & Graphify Sync**: Closed `BUG-054`/`055` per 19 Oct RBAC matrix and added `BUG-095`..`098` (`docs/qa/BUGS.md`), and updated `GRAPHIFY_*` docs + Graphify AST/KG.

## Executive Summary (2026-11-16 — Form Results Board, Local SEO/PWA Updates, Planner Configure & Fixed Forms)

- **Header Identity & CMS Card Alignment (`7e5eedf`)**: Signed-in public header (`PublicLayout.jsx`) now displays the authenticated user's name instead of Sign In / Sign Up buttons, with aligned card CMS actions.
- **Permanent Form Results Board (`2a709c8`)**: Shipped `/operations/forms/results` & `/operations/forms/results/:slug` (`FormResultsBoardPage.jsx`, `formResults.js`, `formResultsApi.js`, `server/provisionStaff.mjs`) with form-kind sub-tabs, board cards, click-to-view full submission modal, search, status/branch/date-range filters, and Owner-only (`BossMich`) edit/delete enforcement.
- **Local Near-Me SEO, AI Visibility, PWA Auto-Update & Realtime Alerts (`3c20c2b`)**: Shipped `LOCAL_BRANCH_PAGES` (`/near-me/*` hubs for Bacoor, Imus, Cavite, Batangas City), `NearestBranchFinder.jsx`, Blog & Branch Schema.org JSON-LD, `scripts/prerender-seo.mjs` (23 static SEO HTML shells), cross-platform `PwaUpdateBanner.jsx` (`/version.json` drift detection + safe non-interrupting auto-reload + `navigator.storage.persist()`), and global realtime toast/chime/app-badge + `public/push-sw.js` push notifications.
- **Planner Configure UX (`6af72a1`)**: Rebuilt `PlanningConfigurePanel.jsx` (`planCategoryRoles.js`, `plannerBoard.js`) to show live saved settings alongside pending changes and explicit role visibility checklists.
- **Fixed Forms, Sequence Reordering & Events RSVP Removal (`8eb0990`)**: Removed Events RSVP form creation/selection from Planner Forms & Events (`PlanningFormsSmartPanel.jsx`, `PlanningPart6Panels.jsx`, `PlanningBoardPage.jsx`), and converted operational forms to fixed non-editable schemas with `FixedSequenceList` (`moveFormField`) sequence reordering, side-by-side real-time `<BrandedOpsForm preview />`, and `Reset order` / `Save order` / `Save & Publish` / `Unpublish` controls.
- **Verification on `8eb0990`**: `npm run lint` (`0`), `npm test` (`2645/2645` across `595` suites), `npm run check` (`ok`), `npm run audit:api-auth` (`36` handlers ok), `npm run build` (23 static SEO shells + SW precache), and Puppeteer `vite preview` verification (`0` page errors, `0` mobile overflow).

## Executive Summary (2026-11-15 — Blog Redesign, Full-Screen Studio & Services Hardening)

- **Services / Packages / Detailing Hardening (`20261115223000_services_packages_detailing_backend_hardening.sql`)**: Enforced `package_components` integrity + `catalog_line_kind` separation across `server/customerPortal.mjs`, `server/publicBook.mjs`, `src/lib/serviceKinds.js`, `src/lib/uiDeadControls.js`, `src/pages/CustomerBookPage.jsx`, and `src/pages/PublicUtilityPage.jsx`.
- **Blog Editorial Redesign & WCAG AAA Contrast (`BlogArticlePreview.jsx`, `BlogPage.jsx`, `BlogPostPage.jsx`, `CustomerBlogPage.jsx`)**: Unified `/blog` and `/blog/:slug` onto Hakum's native `.bredesign` obsidian-navy palette (`#020A31` / `#08133F` / `#F1F1ED` / `#9DB4FF` / `#052699`), fixed CSS specificity clobber on CTAs (`12.04:1`) & related cards (`15.78:1`), fixed Customer dark/light block rendering, and added search + featured lead post + mobile realtime sync.
- **Full CRUD & Full-Screen Real-Time Live Preview (`ContentStudioModal.jsx`, `ContentAdminPage.jsx`, `server/provisionStaff.mjs`, `src/lib/contentCmsApi.js`)**: Fixed `initialData` → `initialValue` prop mismatch on `BlogPostPage.jsx` & `EventSharePage.jsx`, replaced unsafe slug `upsert` with explicit slug-conflict checks (`409`) and `update().eq('id', ...)`, and shipped edge-to-edge Full-Screen (`100dvh`) Split/Preview rendering exact Hakum typography/blocks in real time.
- **Blog/Events DB Optimization (`20261115233000_blogs_events_realtime_grants_and_optimization.sql`)**: Enabled `supabase_realtime` for `blogs` & `events`, trimmed `anon` grants to `SELECT` only, added `blogs_updated_at_idx` & `events_updated_at_idx`, added `sync_cms_content_row()` normalization/status-sync triggers & constraints, and backfilled structured blocks on `toyota-innova-zenix-premium-ceramic-coating`.

## Executive Summary (2026-11-15 — UAT, Real Catalog & Staff Cutover)

- **Real Catalog Cutover (`20261115213000_real_services_products_coffee_menu.sql`)**:
  - Archived placeholder/demo services while preserving historical booking FKs; set **33 active services** (**12 detailing** + **21 car wash/packages/treatments**) with Small/Medium/Large/XL pricing tiers (Motorcycle Wash & Motorcycle Wash + Wax exclude L/XL as N/A).
  - Set **6 Coffee Menu items** (`Americano`, `Café Latte`, `Caramel Macchiato`, `Vanilla Latte`, `Spanish Latte`, `Irish Coffee` — Iced/Hot) and **5 Sellables** (`Hakum Car Spray`, `Hakum Car Scent`, `Hakum Tshirt` S–2XL, `Hakum Car Care Kit`, `Air Spencer`) + Points Shop redemptions (`Hakum Keychain` 20 pts, `Hakum Car Scent` 30 pts, `Hakum Tshirt` 50 pts, `Hakum Car Care Kit` 50 pts, `Air Spencer` 30 pts), seeding missing `product_branch_stock` rows (`50` on active branches `bacoor` & `batangas`).
- **Real Staff Provisioning (`scripts/sync-real-staff.mjs`)**: Synced **15 real named staff accounts** (`8` Team Leads across `bacoor`/`dasmarinas`/`batangas`/`imus`, `3` Branch Admins `Jennica`/`Peter`/`Almirra`, `3` General Admins `Lucy`/`Robert`/`Bryan`, `1` cross-branch Marketing Manager `Mira`) while keeping historical/QA demo logins behind the scenes. `dasmarinas` & `imus` remain `coming_soon = true, is_active = false, is_public = true`.
- **Database & Security Hardening**: Applied `20261018120000_refer_a_friend.sql` (live `referral_program_settings` + `services.referral_eligible`), `20261115103500_referral_sale_fk_indexes.sql` (`0` unindexed FKs in `public`), and `20261115104200_restore_sales_bookings_select.sql` (restored `sales` read access on `bookings`).
- **UAT Code Fixes**: Fixed duplicate `hr` nav group key for Branch Admin (`src/auth/permissions.js`), Marketing & Investor read-only Queue Board gate (`src/pages/OperationsPages.jsx`), `PlanningBoardPage.jsx` hook deps, `serviceKinds.js` detailing floor filter, `CustomerBookPage.jsx` photo fallback, `serviceStartingPrices.js` card slugs, and `tests/uatFixes.test.js` + `tests/guardedMigrationContract.test.js`.
- **Fresh Verification (2026-11-15)**: `npm run lint` (`0` errors), `npm test` (`2618/2618` across `587` suites), `npm run check` (`ok`), `npm run audit:api-auth` (`36` handlers ok), `e2e-role-qa-wave.mjs` (`206/206`), `e2e-ui-money.mjs` (`5/5`), `e2e-ui-p0.mjs` (`9/9`), `e2e-ui-forms.mjs` (`10/10`), `e2e-daily-sheet-money.mjs` (`38` checks), `e2e-sales-bookings.mjs` (`14/14`), `e2e-plate-vehicle-queue.mjs` (`13/13`), `responsive-validation.mjs` (`fail=0 conditional=0`). Note `audit:db` exits 1 only for pre-existing BUG-061 test handoffs (2026-09-29) and push opt-in enrollment (`0/34`), with money reconciliation passing (`1309/1309` sales).

---

## Executive Summary (2026-10-16 evening — strict, pass 2)

Money path: **POS → Daily Sheet → Finance approve** (prior evidence).

**Re-proved ~23:31:** unit transfer/history **14/14**, `check-audit-p2` **ok**, `sms:egress` **FAIL** (`180.190.249.98` / ErrorCode -1), push **0/20**, BUG-094 loop `oldBugRepro:true`/`fixedOk:true`, BUG-061 void guards **5/5 PASS**. Full **2222** / nav / role-wave **not** re-run.

**No new automatable product fix** beyond shipping the already-local BUG-094 patch. Ops blockers unchanged.

Gap map: [`docs/qa/READINESS-GAP-2026-10-16.md`](docs/qa/READINESS-GAP-2026-10-16.md) · Bugs: [`docs/qa/BUGS.md`](docs/qa/BUGS.md).

**Still Continue:** (1) **say “commit”** for BUG-094 · (2) Hakum Static IPs + BrandTxt → SMS · (3) staff Enable alerts · (4) Auth SMTP proof · (5) optional void SQL (guards green).

---

## Executive Summary (historical 2026-10-08)

Since 2026-10-01 the money path is **POS → Daily Sheet (Branch Admin) → Finance approve (Super Admin / ASA) → books**. End of shift, Payroll and My pay are retired. The Daily Sheet has a close-of-day slip (Print / PDF, CSV, Excel); Finance › Daily sheets has search, submitted by, net profit range, quick dates, over/short, and CSV / Excel / Print exports.

Dashboards (2026-10-04): the Floor Board money section follows the Timeline filter (Today / Week / Month / 3 / 6 months / custom) with gross, net, transactions, average and posted net profit vs the prior period, net sales by hour, payment-method and service bars, deductions (discounts, refunds, cancelled estimate, posted expenses) and an always-on per-branch table. POS Today (Branch Admin) adds discounts, refunds, money spent so far (from the daily sheet) and top services.

September 2026 test month (2026-10-04): Bacoor + Batangas have a realistic month in production — 1,221 bookings (1,141 completed cars), 1,288 sales, maintenance, attendance and 60 Daily Sheets reviewed by SA / ASA (approved, returned, reopened). Tagged and removable: [`docs/qa/SEPTEMBER-2026-SEED.md`](docs/qa/SEPTEMBER-2026-SEED.md). Queue, POS, Daily Sheets, P&L and Floor Board agree (**23/23**); screens per role **22/22**; statuses / overrides / approvals by role **20/20** (rolled-back probe).

Fixed while doing it: Team Leads without a customer record could not reach Final check (P0, production); Floor Board 500 for ASA and slow money pages (read policies now evaluate once per query, same access); public Complaints / Partnership / Events forms and SA Data Center 404 (BUG-048 — **closed on production 2026-10-05**: live 405 / 401). **BUG-048 can no longer recur silently**: `tests/apiRouteContract.test.js` fails the build if any `/api/*` path the app calls has neither a serverless function nor a `vercel.json` rewrite, and if any rewrite points at an operation its gateway does not export. That class of break was invisible to build, lint and unit tests — it only existed on the deployed host.

Fresh evidence: **2026-10-09** unit **1674/1674** (2 skipped) and lint **0**, re-verified against the current working tree. Prior **2026-10-04**: nav walk **84/84**, role matrix **52/52**, money UI **5/5**, P0 UI **9/9**, data integrity **PASS**, Daily Sheet live smoke **17/17**, money dashboards **39/39**. Daily Sheet money path **38/38** (2026-10-02). Role×story matrix: [`docs/qa/ROLE-STORY-EVIDENCE.md`](docs/qa/ROLE-STORY-EVIDENCE.md).

Future branch: production Dasma is `dasmarinas` (coming soon); staff hire works on coming-soon; junk `crudtest-*` branches archived. Opening day = flip Active in Branches (no code change). Shop-day **markdown** + **owner HTML/PDF pack** teach Daily Sheet; legacy `user-stories/pdf/process-*` may still be stale.

Production messaging remains **open**: BrandTxt ErrorCode **11** (server IP not whitelisted); Auth SMTP unproven. **Owner daily SMS is intentionally disabled** — Daily Sheet submit / approve use web push.

Canonical audit: [`docs/SYSTEM_AUDIT.md`](docs/SYSTEM_AUDIT.md) · Daily Sheet guide: [`docs/daily-sheet/README.md`](docs/daily-sheet/README.md) · Bugs: [`docs/qa/BUGS.md`](docs/qa/BUGS.md) · Architecture: [`docs/architecture/shop-day-flops.workflow.html`](docs/architecture/shop-day-flops.workflow.html)

## Production database audit (2026-10-08)

Read-only pass over production with the service-role key, because the anon role cannot see
the RLS-protected rows that matter most. **Nothing was written.** The read-only property is
asserted, not trusted: `tests/dbAuditSafety.test.js` (10 tests) fails the build if a mutating
call appears, and `scripts/revert-prove-db-audit.mjs` reintroduces each bug class and requires
the suite to go red. Report: [`e2e-evidence/db-audit/db-audit.json`](e2e-evidence/db-audit/db-audit.json).

| Area | Result |
|------|--------|
| Sales | 1,307 sales, 1,293 paid, **₱1,624,822.00** |
| Sale lines | **1,307 / 1,307** reconcile to their sale |
| Currency | uniform PHP; **0** sales carry a `transaction_id` (no double-count) |
| Bookings | 1,312 total — completed 1,172, cancelled 84, no_show 16, waiting 13, pending 11, for_payment 4, confirmed 6, in_progress 6 |
| Staff | 25 rows, 19 active, 1 BossMich; no unknown roles |
| Daily Sheets | 60 total (58 approved, 1 returned, 1 submitted); no negative money, no duplicate branch/day sheets, no cash advances posted to expenses |

Three findings, all in [`docs/qa/BUGS.md`](docs/qa/BUGS.md): **BUG-061** 2 POS handoffs
stranded since 2026-09-29 (**₱5,397.50** unbooked — operational, needs a Branch Admin to ring
them up); **BUG-062** push enrollment **0 of 19**, with 3 orphan subscriptions; **BUG-063** 4
`transactions` rows (₱2,400) stuck in a status no code path can settle — historical residue from a
defect already fixed on 2026-07-15, no money at risk.

**Correction, 2026-10-08.** This audit initially recorded `transactions` as a *dead* ledger with zero
references, because the reference search covered `src/`, `server/` and `api/` only. That was wrong:
the write path is in the database, not the app. `complete_pos_sale` settles the table
(`20260819081507…sql:155`) and the queue hand-off function creates rows in it
(`20260812133000…sql:233`). Chasing that produced a real contract now pinned by tests: the hand-off
creates `pending_payment` and the POS settles exactly `pending_payment`, so the two ends agree and
new money cannot strand. The 4 stuck rows date to 2026-07-07/10, the window when migration
`20260707132730` inserted `pending` instead; `20260715153235` corrected it. **The defect is fixed and
is not recurring.** The lesson generalises: a reference search over application code cannot
establish that a table is unused when database functions can reach it.

**Correction, 2026-10-09 — BUG-061 downgraded to Low.** I first filed the two incomplete POS hand-offs
(₱5,397.50) as a High unbooked-revenue blocker and told the reader to ring them up at POS. **That
advice would have been wrong.** The only customers behind them are `Walk-in · ABC124`
(phone `0912345678`) and `test run` (phone `09999999999`, first/last name literally test/run), both
auto-created minutes before their hand-off, and **neither has ever produced a single sale**.
2026-09-29 is the *only* hand-off day with anything incomplete, and it is *only* days where 100% of
customers look like placeholders. Ringing them up would post **₱5,100 of test data into the real
books**. They are stale rows to void or archive, not revenue to collect. Confirm it was a POS test
day before touching them.

## Daily Sheet verification status (2026-10-09)

**The POS → Daily Sheet → Finance approve → books path has never run on real data.** All **60 of 60**
`daily_sheets` are September 2026, which is the seeded demo month. Real POS activity is **9 sales**
(4 August, 5 July) and **not one of them has a Daily Sheet**. The close-of-day path a Branch Admin
runs at 6pm has never been exercised by real trading.

**Correction, 2026-10-09 — a previous version of this document reported "108 discrepancies" across
the sheets. Every one of those 108 was a bug in my own audit, not in the app.** The reconciliation
had reimplemented the sheet arithmetic and got it wrong three times:

| My assertion | The app's actual rule (`src/lib/salesSummary.js` `rollupSales`) | Sheets wrongly flagged |
|---|---|---|
| `net == gross − discounts` | `net = gross − discounts − **refunds**` | 6 (every day with a refund) |
| `byMethod == gross` | `byMethod` sums **paid** sales, so it equals **net** | 46 |
| `expectedCash = cash − expenses + float + caRepaid` | also subtracts **caReleased** | every sheet that released a cash advance |

Recomputed with the app's own `computeSheetTotals()` from `src/lib/dailySheet.js`, **all 60 sheets
match exactly — 0 mismatches.** The sheet arithmetic is correct, and it is now verified against
stored production data rather than asserted about it.

Both the audit and the probe now **import** that function instead of restating it. A reimplemented
invariant drifts from the thing it exists to watch; an imported one cannot, and that import is now
locked by tests plus revert-prove.

**The seeded demo month is a faithful model of a real sheet** — the earlier claim that it was not is
retracted. What seed data still cannot establish is that real trading produces a real sheet. The
audit now flags that gap directly.

## The last link: database → screen (2026-10-09)

The chain had been verified link by link and **never end to end**. `sales ↔ line items` ✓,
`sales + lines → stored totals` ✓, and `stored totals → **the screen an owner reads**` — never
checked. A screen that renders a stale or wrong figure leaves the database correct and every other
gate green.

`npm run check:sheet-ui` (`scripts/check-sheet-ui.mjs`) runs two phases, because Finance is back
office and POS is the surface a shop day actually runs on:

- **Phase 1 — Finance.** Signs in as Super Admin, opens Finance → Daily sheets for a pinned range,
  reads the rendered table and compares every figure to the stored totals.
  **Result: 60 of 60 sheets, all four money columns, every figure identical.**
- **Phase 2 — the till.** Signs in as the **Branch Admin** (`admin@hakumautocare.com`, branch
  `bacoor`), opens `/operations/pos?tab=sheet&date=2026-09-30` and compares the summary panel.
  This is a different component with a different money formatter, so a disagreement here would be
  invisible to phase 1. **Result: 4 of 4 figures identical** (`Net sales ₱39,052.50`,
  `Expenses (₱1,515.00)`, `Salaries (₱7,914.63)`, `Net profit ₱29,622.87`).

  Two details this phase had to get right, both now locked by tests:

  - **The sign convention differs.** `DailySheetPanel` renders `<Money minor={-totals.expensesMinor} />`,
    so Expenses and Salaries appear as negatives of the stored positive totals. Comparing them
    straight through would have reported a discrepancy on every sheet.
  - **The role is a representativeness choice, not a permission requirement.** `canEditDailySheet`
    admits `BossMich` as well as `admin` (`src/lib/dailySheet.js:41`), so a Super Admin *would* have
    rendered the summary. An earlier version of this test claimed otherwise; it was wrong and was
    corrected by reading the gate instead of assuming it. What the Branch Admin adds is branch
    scoping — a sheet from the wrong branch would render different figures and be caught. The silent
    failure the guard exists for is the other one: `resolvePosShellTab` drops `tab=sheet` to
    `checkout` **with no error** for any role that fails the gate, so an unrendered summary is a
    hard failure, never a pass.

Getting there took three false passes, each now locked by a test:

| False pass | Why it looked fine |
|---|---|
| compared **1 of 60** sheets | the tab defaults to `status=submitted` — a review inbox by design, not a bug; the check must ask for `status=all` |
| compared **0 of 60** and said "nothing to compare" | the Finance skeleton reads as an empty table; an empty table must never be a pass, and the readiness wait must key on the loading state |
| reported **60 discrepancies** | the screen renders the branch *slug* when the name is missing from its options (bacoor); keying only on the name mismatches every such row |

Adding phase 2 then **broke one of those proofs**, which the mutation harness caught: phase 1's
empty-table guard asserted a bare `/NOT VERIFIED/`, and phase 2 introduced a second `NOT VERIFIED`
line that satisfied it. The assertion is now anchored to its own sentence, so mutating phase 1's
text back into a "PASS" turns the suite red again. A proof that silently stops proving anything is
worse than no proof, and only mutation-testing finds that class of bug.

To close the remaining gap honestly: close one real shop day end to end, then re-run
`npm run audit:db` and `npm run check:sheet-ui`.

## SMS product policy (always)

- BusyBee / BrandTxt: **outbound only** (status + reminders). **No inbound / no reply inbox.**
- **No owner daily close SMS** — Daily Sheet submit / approve notify by **web push**.
- Optional fixed-egress path: `BUSYBEE_RELAY_URL` + `api/busybee-relay.js` (unit-proven); still needs a whitelisted host IP.

## Fresh verification (2026-10-04)

| Check | Result |
|-------|--------|
| `npm test` | **1518/1518** (2026-10-07) |
| `npx eslint .` | exit **0** |
| `npm run build` | exit **0** |
| `e2e:nav-walk` (every role × every sidebar link) | **84/84** (2026-10-04); BUG-048 Data Center / public-inquiry **closed live** 2026-10-05 |
| `scripts/verify-september-2026.mjs` (read-only) | **23/23** |
| `scripts/_september-shots.mjs` (read-only, SA / ASA / BA ×2 / TL, 375 + 1440) | **22/22** on production |
| `supabase/tests/daily_flow_role_probe.sql` (rolled back) | **20/20** |
| `e2e:role-qa` | **52/52** (Branch Admin denied Queue by design) |
| `e2e:role-qa-wave` | **179/179** (2026-10-08). First run read 166/169 with `fatal: Execution context was destroyed` and an immediate re-run gave 179/179 — a navigation race, not a product fault. **BUG-064, closed**: `scripts/lib/safe-evaluate.mjs` retries the race instead of letting it abort the run and silently drop ~10 checks. A gate that fails for reasons unrelated to the product is a gate people learn to ignore. **BUG-067 (2026-10-09) — BUG-064 came back through the other door.** BUG-064 guarded `page.evaluate` and left `page.goto` bare, so a transient `ERR_ABORTED` on `/operations/attendance` unwound to the top-level catch and ended a run at **87/87**. The total falling is the tell: checks that never ran cannot fail. Every navigation now goes through `gotoRoute()`, which retries and returns a result, so an unloadable route is a failure of *that route* and the walk continues. `tests/roleQaHarness.test.js` fails if any `page.goto` outside that helper is unguarded. Re-ran 2026-10-09: **179/179, 178/179, 179/179** — the single failure was no longer opaque, it named itself (`marketing.console … @/operations/bookings`), which is what located it |
| `e2e:ui-money` | **5/5** (rewritten for the Daily Sheet) |
| `e2e:ui-p0` | **9/9** |
| `e2e:integrity` | **PASS** |
| `scripts/_daily-sheet-live-smoke.mjs` (read-only, aborts writes) | **17/17** local + production |
| `scripts/_ops-pages-shots.mjs` (money dashboards, full page, 3 widths, incl. Floor Board on "3 months" with real sales) | **39/39**, ready in ~1.6–2.6 s |
| `e2e:daily-sheet-money` (live RPCs, sandbox day wiped) | **38/38** (2026-10-02) |
| `e2e:lifecycle-flops` | Script **Daily Sheet–aware** (read-only today sheet); money writes on `e2e:daily-sheet-money`. **Live re-run deferred** (would pay a real sale onto today’s sheet) |
| Real-device push audit (`push-audit-events.mjs`) | **NOT RE-RUN** since the Daily Sheet |

## Soft-launch vs production

| Gate | Status |
|------|--------|
| Soft-launch shop-day (Daily Sheet money path) | **MET** (2026-10-04) |
| Production SMS / SMTP / Static IPs | **NOT MET** |
| Archify shop-day map | **MET** (claim unchanged) |

## Known follow-ups

- Dropping the locked payroll tables needs a separate migration and the owner's OK.
- `20260929090000_visit_stamp.sql` is unapplied on production; no app code calls it.
- Production has no real Daily Sheet yet; the 60 September seed sheets show the lists, filters and review drawer in a browser. **Wipe the September test month before go-live** (`scripts/seed/wipe-september-2026.sql`) or keep it as training data — owner's call.
- **Push delivery:** the path itself is **proven sound** (2026-10-08) — `POST /api/push-subscribe` returns `401 {"error":"Sign in required"}` on production rather than 404, `handlePushSubscribeRequest` keys each row on `auth.getUser(token).id`, and `sendWebPushToUsers` prunes endpoints that answer 404/410. The 3 rows in `push_subscriptions` all belong to `demo.customer@hakumautocare.com` (`role: customer`), **not** to staff and **not** orphans. So **0 of 19 staff** is a pure enrollment gap: each member enables alerts on their own device. Not a code fix, and none is proposed ([`PUSH-CHECKLIST.md`](docs/qa/PUSH-CHECKLIST.md)).
- **P2 docs:** legacy per-process PDFs under `docs/user-stories/pdf/` may still show old close/pay — prefer the regenerated OWNER pack.
- `send_queue_ticket_to_payment` still fills `transactions.recorded_by` from a customers lookup, so the pending-payment transaction has no recorder for most staff (the paid sale records the cashier). Low; not on the money path.
- Xero gaps by choice: aged payables, balance sheet, bank reconciliation, VAT.
- Floor Board money pages all sales in the timeline in the browser (1000 rows per request). Fine at today's volume; move to an RPC if 6-month all-branch views get slow.
- Ops Lead still sees the flat Financials tiles on the Floor Board (pre-existing; the new money panel is SA / ASA finance view only). Decide whether Ops Lead should see money at all.

## Uncommitted work at risk (2026-10-07)

`main` is level with `origin/main` at `1e0311b`, but the working tree carries a **whole uncommitted work unit**:

| Area | Uncommitted |
|------|-------------|
| Source | 33 files, ~1,250 insertions / ~600 deletions across `src/`, `server/`, `vite.config.js` |
| **Untracked source** | `src/lib/branchListFilter.js` — **imported by `BranchesManagePage.jsx`** |
| **Untracked migrations** | `20261006120000_attendance_geo_spoof_alerts.sql`, `20261006130000_archive_e2e_leftovers.sql` — **already applied in production** |
| Untracked tests | `tests/branchListFilter.test.js`, `tests/crudCreateModals.test.js`, `tests/bookingCalendarControlled.test.js` |
| Untracked script | `scripts/_dead-button-crawl.mjs` |
| Docs | 19 files, incl. `CHANGELOG.md`, `MONEY-CONTRACT.md`, this file |
| Evidence | 211 modified + 389 untracked PNG/txt under `e2e-evidence/` |
| Scratch | **220 untracked `tmp-*.txt`** at repo root, none covered by `.gitignore` |

Risk: production already runs `geo_clock_in` and has `attendance_location_alerts`, but neither the migration nor the client code is in git. A clean clone cannot rebuild the database or that feature, and `git clean` would delete the migrations outright. `HEAD` itself is self-consistent and still builds — this is durability risk, not a broken `main`.

## Recommended Next Action

**Continue — not finished.** See [`docs/qa/ROLE-STORY-EVIDENCE.md`](docs/qa/ROLE-STORY-EVIDENCE.md).

1. **Push:** BossMich, Luci (ASA), each Branch Admin → Account → **Enable alerts** → Test alert. Re-run `PUSH_AUDIT=1` after that. **Do not test SMS yet.**  
2. Archive or ignore legacy `user-stories/pdf/process-*` (OWNER pack is current).  
3. Persona deep QA (Sales / Marketing / Video / Customer portal).  
4. Owner: wipe September seed before go-live?
