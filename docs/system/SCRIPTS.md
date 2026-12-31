# Scripts (generated, do not edit)

Every script in `scripts/` and `scripts/qa/`, from the code: `npm run docs:scripts` regenerates this page and `tests/scriptsIndex.test.js` fails when it is out of date. Undo scripts for migrations are in `scripts/rollback/` (one per migration, listed by `tests/guardedMigrationContract.test.js`). Which old `scripts/e2e-*` files Playwright has replaced: [E2E-SCRIPT-RETIREMENT.md](E2E-SCRIPT-RETIREMENT.md).

**230** scripts: **73** routine (an npm script or the workflow docs name it) · **54** helpers (only other code uses them) · **103** one-offs (nothing names them: kept as a record of an investigation; safe to archive, never to run on production without reading first).

## npm scripts

| npm run | Runs |
|---|---|
| `dev` | `vite` |
| `build` | `vite build && node scripts/prerender-seo.mjs` |
| `generate:brand-meta` | `node scripts/generate-brand-meta-assets.mjs` |
| `generate:flowcharts-pdf` | `node scripts/export-flowcharts-pdf.mjs` |
| `generate:owner-stories` | `node scripts/export-user-stories-pdf.mjs` |
| `verify:owner-stories` | `node scripts/verify-owner-stories.mjs` |
| `lint` | `eslint .` |
| `test` | `node scripts/run-unit-tests.mjs` |
| `verify` | `node scripts/verify.mjs` |
| `next` | `node scripts/next-steps.mjs` |
| `docs:scripts` | `node scripts/scripts-index.mjs` |
| `ready` | `node scripts/ready.mjs` |
| `probe:envs` | `node scripts/probe-environments.mjs` |
| `after-push` | `node scripts/after-push.mjs` |
| `qa:newkey` | `node scripts/new-qa-key.mjs` |
| `test:browser` | `node --test --test-concurrency=3 tests/*.browser.test.js` |
| `e2e:mock` | `node e2e/run.mjs mock` |
| `e2e:docs` | `node e2e/run.mjs mock --docs` |
| `e2e:local` | `node e2e/run.mjs local` |
| `e2e:vercel` | `node e2e/run.mjs vercel` |
| `e2e:prod` | `node e2e/run.mjs prod` |
| `e2e:signin` | `node e2e/signin.mjs` |
| `e2e:report` | `playwright show-report e2e/.output/report` |
| `test:system` | `node e2e/run.mjs mock` |
| `test:readiness` | `node scripts/e2e-ultimate-readiness.mjs` |
| `preview` | `vite preview` |
| `e2e:newrequest` | `node scripts/e2e-newrequest.mjs` |
| `e2e:integrity` | `node scripts/e2e-data-integrity.mjs` |
| `e2e:request` | `node scripts/e2e-request-brief.mjs` |
| `e2e:cutover` | `node scripts/e2e-ops-cutover.mjs` |
| `e2e:daily-sheet-money` | `node scripts/e2e-daily-sheet-money.mjs` |
| `e2e:ui-p0` | `node scripts/e2e-ui-p0.mjs` |
| `e2e:ui-money` | `node scripts/e2e-ui-money.mjs` |
| `e2e:money-path` | `node scripts/e2e-money-path-ui.mjs` |
| `e2e:role-qa` | `node scripts/e2e-role-qa.mjs` |
| `e2e:role-qa-wave` | `node scripts/e2e-role-qa-wave.mjs` |
| `e2e:nav-walk` | `node scripts/e2e-nav-walk.mjs` |
| `e2e:db-refusals` | `node scripts/e2e-db-rbac-refusals.mjs` |
| `e2e:sidebar-820` | `node scripts/e2e-sidebar-820.mjs` |
| `e2e:push-real` | `node scripts/e2e-push-real.mjs` |
| `e2e:lifecycle-flops` | `node scripts/e2e-lifecycle-flops.mjs` |
| `e2e:responsive` | `node scripts/responsive-validation.mjs` |
| `archify` | `node scripts/archify.mjs` |
| `archify:doctor` | `node scripts/archify.mjs doctor` |
| `archify:check` | `node scripts/check-archify.mjs` |
| `archify:audit` | `node scripts/check-archify.mjs --full` |
| `archify:analyze` | `node scripts/archify.mjs code-analysis prepare . --config archify.config.json --ir docs/architecture/hakum-platform.architecture.json --map docs/architecture/archify-map.json --language ts --baseline docs/architecture/archify-baseline.json --out .archify/code-analysis` |
| `sms:egress` | `node scripts/check-busybee-egress.mjs` |
| `sms:handset` | `node scripts/smoke-busybee.mjs` |
| `ops:daily-ops` | `node scripts/ops-admin-daily-ops.mjs` |
| `check:live-queue` | `node scripts/check-live-queue-path.mjs` |
| `check:planning` | `node scripts/check-planning.mjs` |
| `check:portal` | `node scripts/check-portal-actions.mjs` |
| `check:settings-auth` | `node scripts/check-user-settings-auth.mjs` |
| `check:customer` | `node scripts/customer-regression-check.mjs` |
| `check` | `npm run check:planning && npm run check:portal && npm run check:settings-auth && npm run check:customer && npm run check:live-queue` |
| `audit:db` | `node scripts/audit-db-deep.mjs` |
| `audit:db:prove` | `node scripts/revert-prove-db-audit.mjs` |
| `check:sheet-ui` | `node scripts/check-sheet-ui.mjs` |
| `probe:bookings-401` | `node scripts/probe-bookings-401.mjs` |
| `probe:session-scrub-401` | `node scripts/probe-session-scrub-401.mjs` |
| `audit:api-auth` | `node scripts/audit-api-auth.mjs` |

## Gates and readiness

| Script | Kind | What it does | Named by |
|---|---|---|---|
| `after-push.mjs` | routine | After a push to main: wait until the main domain and the Vercel link both serve this commit (their /version.json), | `npm run after-push` · code |
| `archify.mjs` | routine | Thin wrapper so `npm run archify -- doctor` hits the global Archify skill. | `npm run archify`, `npm run archify:doctor`, `npm run archify:analyze` · docs · code |
| `archifyBin.mjs` | routine | Where the Archify CLI lives on this machine. ARCHIFY_BIN wins; otherwise the first skills folder that has it | docs · code |
| `buildStamp.mjs` | routine | What the build says about itself in /version.json: a version (for the "new version" prompt), the build time and | docs · code |
| `check-archify.mjs` | routine | — | `npm run archify:check`, `npm run archify:audit` · code |
| `check-bundle-secrets.mjs` | helper | Fail if the built bundle contains anything privileged. | code |
| `next-steps.mjs` | routine | Prints what to do next and writes docs/system/NEXT.md. Read-only apart from that one file. | `npm run next` |
| `ready.mjs` | routine | GO / NO-GO for the live system.  npm run ready        (quick, read-only probes of production) | `npm run ready` · docs · code |
| `run-unit-tests.mjs` | routine | Cross-platform unit runner for node:test (Windows-safe). | `npm run test` · code |
| `scripts-index.mjs` | routine | Writes docs/system/SCRIPTS.md: every script in scripts/ (and scripts/qa/), what its header says it does, and whether | `npm run docs:scripts` · code |
| `verify.mjs` | routine | One command to check "is it still good?" without repeating work or hanging. | `npm run verify` · docs · code |

## Live checks (read-only probes of production)

| Script | Kind | What it does | Named by |
|---|---|---|---|
| `check-auth-token.mjs` | one-off | Self-check: getAccessTokenFresh near-expiry refresh contract (no network). | — |
| `check-session.mjs` | helper | Session management invariants + docs presence. | code |
| `db-load-burst.mjs` | routine | Read-only burst: N parallel heavy reads per QA account; counts errors and slowest time (K11 / D-048). | docs · code |
| `db-read-timings.mjs` | routine | Read-only: mint a session for QA accounts (no password, as /api/demo-login does) and time the heaviest app reads. | docs |
| `db-rls-error-scan.mjs` | routine | Read-only: scan production logs for the RLS / permission errors real users hit in the app. | docs · code |
| `live-vitals.mjs` | routine | Live speed check (K08), read-only: opens public pages on the live site as a signed-out visitor, once on a | docs |
| `probe-auth-signup.mjs` | routine | Is Supabase Auth open sign-up closed (D-007)? Reads the auth config with the Management token, and only when the | docs · code |
| `probe-bookings-401.mjs` | routine | Probe the intermittent 401 on /operations/bookings (BUG-067). | `npm run probe:bookings-401` · code |
| `probe-branch-residue.mjs` | helper | READ-ONLY: how many branches are test residue, and has any of it touched money? | code |
| `probe-busybee.mjs` | one-off | Probe BusyBee Balance — reads credentials from .env only (never hardcode keys). | — |
| `probe-daily-sheet-cash-bucket.sql` | one-off | BUG-086 probe: does daily_sheet_server_totals count a blank or padded payment | — |
| `probe-daily-sheet-self-approval.sql` | one-off | BUG-085 probe: can a reviewer approve a Daily Sheet they submitted? | — |
| `probe-daily-sheets.mjs` | helper | READ-ONLY: does each stored Daily Sheet match what the app would compute? | code |
| `probe-demo-login.mjs` | helper | READ-ONLY diagnostic: why does the ui-p0 e2e see "Invalid email or password" | code |
| `probe-environments.mjs` | routine | Read-only check of the two live addresses: the main domain and the Vercel test link. | `npm run probe:envs` · code |
| `probe-legacy-rpc-revoked.sql` | one-off | BUG-093 probe: legacy SECURITY DEFINER RPCs still callable from the browser. | — |
| `probe-live-security-state.mjs` | helper | READ-ONLY independent verification that the security migrations are actually | code |
| `probe-notification-links.mjs` | routine | READ-ONLY: do stored notification URLs actually deep-link where staff expect? | docs · code |
| `probe-notification-reachability.mjs` | routine | READ-ONLY: can the person who received a notification actually open it? | docs · code |
| `probe-payment-method-drift.mjs` | helper | READ-ONLY. Does the sales table hold payment_method values the Daily Sheet's | code |
| `probe-qa-footprint.mjs` | routine | READ-ONLY (F06): do the QA staff accounts appear in payroll, payslips, Daily Sheet pay lines, pay packages or crew KPI? | docs · code |
| `probe-queue-board-overflow.mjs` | one-off | Queue board overflow probe — no horizontal scroll at key viewports. | — |
| `probe-remount-blast-radius.mjs` | helper | READ-ONLY: how many customers would be damaged if a POS re-provision | code |
| `probe-rls-role-matrix.sql` | one-off | Role matrix probe for BUG-069/070/071/079/080 (expenses, customers, | — |
| `probe-salary-account-invariant.mjs` | one-off | READ-ONLY. Is account 14 (the one review_daily_sheet posts salary lines to) | — |
| `probe-sept29-activity.mjs` | helper | READ-ONLY: was 2026-09-29 a manual QA day rather than real trading? | code |
| `probe-session-scrub-401.mjs` | routine | BUG-067 — force the hypothesised mechanism instead of waiting for a coincidence. | `npm run probe:session-scrub-401` |
| `probe-sheet-formula.mjs` | one-off | READ-ONLY: check the probe's arithmetic against the app's ACTUAL formula. | — |
| `probe-sheet-read-scope.mjs` | one-off | READ-ONLY. check:sheet-ui phase 2 regressed after the security migrations: | — |
| `probe-shop-day-lifecycle.sql` | one-off | Shop-day lifecycle probe: one same-day Carwash ticket from waiting to paid, | — |
| `probe-shop-tv.mjs` | one-off | Public shop TV probe — no login. Landscape overflow + lane count. | — |
| `probe-stranded-customers.mjs` | helper | READ-ONLY: do the two stranded hand-offs point at real customers, or test | code |
| `probe-stranded-detail.mjs` | helper | READ-ONLY: exact provenance of the two stranded POS hand-offs. | code |
| `probe-stranded-handoffs.mjs` | helper | READ-ONLY: are the stranded POS hand-offs real revenue or September seed data? | code |
| `probe-stranded-sheets.mjs` | one-off | READ-ONLY readiness check: is any Daily Sheet currently stranded? | — |
| `probe-tl-crew-scope.mjs` | helper | READ-ONLY: do Team Leads and crew actually see only their own branch, and | code |
| `probe-transactions.mjs` | helper | READ-ONLY probe: is `transactions` a live ledger, and does it agree with | code |
| `probe-void-preconditions.mjs` | one-off | READ-ONLY: would the void migration abort on today's production data? | — |
| `rls-visibility-snapshot.mjs` | routine | Read-only. For every QA account, records which rows it can see in the tables a policy change touches: | docs |
| `sms-delivery-audit.mjs` | routine | Read-only: did our texts reach phones? (D-070) | docs |

## Proofs on the real database (rolled back)

| Script | Kind | What it does | Named by |
|---|---|---|---|
| `prove-clock-in.mjs` | routine | E06 live proof of the clock-in rules at Dasmariñas, with nothing saved. One transaction on production that always | docs · code |
| `prove-concurrency.mjs` | routine | Many people at the same moment, on the live database. Three proofs; everything it writes is its own and is removed: | docs · code |
| `prove-customer-reads.mjs` | routine | Live proof of who may read customers' names and phone numbers (D-125, owner decision 31 Dec 2026: customers are | docs · code |
| `prove-flow-contracts.mjs` | routine | Live proof of the screen saves no other test reaches (the mocked backend has no answer for them). One transaction on | docs · code |
| `prove-rpc-guards.mjs` | routine | Live proof that every database function checks who is calling. One transaction on production that always ends in a | docs · code |
| `qa-birthday-rollback.sql` | one-off | — | — |
| `qa-daily-sheet-rollback.sql` | one-off | — | — |
| `qa-points-rollback.sql` | one-off | — | — |
| `qa-vouchers-rollback.sql` | one-off | — | — |
| `revert-prove-db-audit.mjs` | routine | Revert-prove harness for the db-audit safety tests. | `npm run audit:db:prove` · code |
| `verify-after-rls-migration.sql` | one-off | Post-migration verification for BUG-069 / BUG-070 / BUG-071 / BUG-079. | — |

## Browser journeys and QA runs

| Script | Kind | What it does | Named by |
|---|---|---|---|
| `_qa-live-smoke.mjs` | one-off | Live Phase C smoke against VITE_SUPABASE_* (read-mostly). | — |
| `_qa-live-writes.mjs` | one-off | Principal QA Phase C live writes (anon client + RLS). | — |
| `customer-regression-check.mjs` | routine | Static regression checks for customer critical/high fixes. | `npm run check:customer` |
| `e2e-attendance.mjs` | helper | Attendance system smoke: schema cols, CRUD override, geofence helpers. | code |
| `e2e-customer-notify-crm.mjs` | one-off | Customer notify + CRM message path (inbox/push). SMS provider may fail; inbox must land. | — |
| `e2e-daily-sheet-money.mjs` | routine | Live Daily Sheet money path against the real Supabase project (sandbox day 2000-01-03, bacoor). | `npm run e2e:daily-sheet-money` · code |
| `e2e-data-integrity.mjs` | routine | Data-proof + future-proof integrity for newrequest Parts 1–9. | `npm run e2e:integrity` · code |
| `e2e-db-rbac-refusals.mjs` | routine | — | `npm run e2e:db-refusals` |
| `e2e-history-banner.mjs` | one-off | global document | — |
| `e2e-lifecycle-day-close.mjs` | one-off | — | — |
| `e2e-lifecycle-day.mjs` | one-off | One shop day on QA plates. Uses each role's login and the same writes the pages use. | — |
| `e2e-lifecycle-flops.mjs` | routine | Soft-launch shop-day FLOPS: mutating API day + Puppeteer screenshots + CDP frame pack. | `npm run e2e:lifecycle-flops` · code |
| `e2e-lifecycle-walk.mjs` | one-off | Daily-lifecycle screenshot walk. Opens each station a shop day uses. | — |
| `e2e-live-mutations.mjs` | helper | Live DB Mutation & Full End-to-End E2E Verification against https://hakumauto.vercel.app | code |
| `e2e-main-domain-and-system-verify.mjs` | one-off | global document, window | — |
| `e2e-maintenance-arrive.mjs` | one-off | Live seam: due paint-maintenance schedule → POST arrive → waiting booking on board. | — |
| `e2e-money-path-ui.mjs` | routine | Money-path deep UI pack (non-destructive). | `npm run e2e:money-path` |
| `e2e-nav-walk.mjs` | routine | Nav walk: every ops persona → every sidebar link they actually see. | `npm run e2e:nav-walk` · code |
| `e2e-newrequest.mjs` | routine | Master E2E for newrequest Parts 1–9. | `npm run e2e:newrequest` |
| `e2e-ops-cutover.mjs` | routine | New Revisions ops cutover smoke — live Supabase + server seams. | `npm run e2e:cutover` · code |
| `e2e-part4-crew-tasks.mjs` | helper | Part 4: crew username + plan_card_assignees smoke. | code |
| `e2e-part5-finance.mjs` | helper | Part 5: finance category kinds + sales summary + quote helper smoke. | code |
| `e2e-part6-planning.mjs` | helper | Part 6: planning catalogs + forms + event slug smoke. | code |
| `e2e-part7-crm-bookings.mjs` | helper | Part 7: CRM insights helpers + bookings/sales columns smoke. | code |
| `e2e-part8.mjs` | helper | Part 8 smoke: vehicle_catalog + audit helper + KPI RPC roles. | code |
| `e2e-planning.mjs` | one-off | Live planning board smoke: Super Admin CRUD, Admin read-only. | — |
| `e2e-plate-vehicle-queue.mjs` | one-off | E2E: plate autofill + PH brand/model catalog + queue ticket create + status path. | — |
| `e2e-pos-part2.mjs` | helper | Part 2 POS shell smoke: catalog columns, vehicle_sizes, provision roles, handoff RPC. | code |
| `e2e-pos-ticket-customer.mjs` | one-off | Branch Admin captures the customer at POS (TL no longer does). Runs the real server handler | — |
| `e2e-push-and-redirect-ui.mjs` | one-off | global window, document, location, HTMLInputElement | — |
| `e2e-push-notifications.mjs` | one-off | Live E2E: VAPID + subscribe (all roles) + resolve fan-out + notify inbox/push path. | — |
| `e2e-push-real.mjs` | routine | Real Web Push delivery in installed browsers (not fake endpoints). | `npm run e2e:push-real` |
| `e2e-queue-part3.mjs` | helper | Part 3 queue/dashboard smoke: redo enum, visit_group, timing settings, helpers. | code |
| `e2e-queue-sms-pos.mjs` | one-off | E2E QA: customer book → TL queue statuses → POS complete, with SMS to test phone. | — |
| `e2e-rbac-matrix.mjs` | helper | Part 9: full RBAC matrix across roles + Part 1–8 route/grant checks + DB smoke. | code |
| `e2e-rbac-part1.mjs` | helper | Part 1 RBAC live smoke: matrix helpers + DB role/grants/branches. | code |
| `e2e-readiness.mjs` | helper | Readiness smoke for AUDIT_CHECKLIST P4 (live Supabase + env). | code |
| `e2e-real-customer-status-sms.mjs` | helper | Principal QA: real customer + detailing + package status SMS + CRM retention blast (live BusyBee). | code |
| `e2e-request-brief.mjs` | routine | Principal QA E2E for request.md — frontend contracts + live backend + build. | `npm run e2e:request` |
| `e2e-revision-qa.mjs` | one-off | Revision & QA checklist browser verification (Hakum). Evidence: e2e-evidence/revision-qa/ | — |
| `e2e-role-qa-wave.mjs` | routine | Multi-role QA harness — one command, every persona, real journeys. | `npm run e2e:role-qa-wave` · code |
| `e2e-role-qa.mjs` | routine | Role-matrix Puppeteer pack: login → home allow + one deny URL per persona. | `npm run e2e:role-qa` · code |
| `e2e-sales-bookings.mjs` | one-off | Live sales path: login → gates → create/edit details → status via booking-status API → waiting denied. | — |
| `e2e-sidebar-820.mjs` | routine | global document, window, getComputedStyle | `npm run e2e:sidebar-820` |
| `e2e-ui-forms.mjs` | one-off | Form builder QA: planner Forms tab (detailing + QR) + public /f/:slug submit. | — |
| `e2e-ui-money.mjs` | routine | BUG-007 money path UI pack (Puppeteer). | `npm run e2e:ui-money` · code |
| `e2e-ui-p0.mjs` | routine | P0 Puppeteer UI flows: ops login (admin/TL/staff), customer sign-in, | `npm run e2e:ui-p0` · code |
| `e2e-ultimate-readiness.mjs` | routine | Ultimate readiness orchestrator. | `npm run test:readiness` · code |
| `e2e-walkin-history-transfer.mjs` | one-off | Live seam: walk-in orphan booking → signupCustomer history flags → BA transfer + maintenance follow. | — |
| `marketing-regression-check.mjs` | one-off | — | — |
| `qa-api-read-auth.mjs` | one-off | — | — |
| `qa-birthday-ui.mjs` | one-off | global document | — |
| `qa-browser-matrix.mjs` | one-off | Read-only built-app smoke. Uses external Playwright tooling; no app API mocks. | — |
| `qa-cash-advance-error.mjs` | one-off | Read-only UAT fault injection: an unavailable ledger must not mean zero debt. | — |
| `qa-customer-points-ui.mjs` | one-off | Bounded real customer claim → staff UI handover. No existing customer/product is mutated. | — |
| `qa-exhaustive-routes-and-tabs.mjs` | one-off | global document, window, location, getComputedStyle | — |
| `qa-frontend-rls-audit.mjs` | one-off | global document, location | — |
| `qa-gateway-security-and-notifications.mjs` | one-off | Bounded verification for: | — |
| `qa-interactive-uat-suite.mjs` | one-off | Interactive UAT E2E Suite against current UAT Supabase project (zero new DB branches, zero real SMS/emails). | — |
| `qa-sales-summary-roles.mjs` | one-off | Real Auth/PostgREST comparison of reporting view to each actor's own sales rows. Read only. | — |
| `qa-sms-self-test.mjs` | one-off | One-shot QA: send a self-test SMS to a known customer phone. | — |
| `qa-sms-shop-gate.mjs` | helper | Prove shop SMS is ON and a send reaches BusyBee through the real gate | code |
| `qa-viewports-and-vitals.mjs` | one-off | global document, window | — |
| `qa-vouchers-ui.mjs` | one-off | global document | — |
| `responsive-validation.mjs` | routine | Responsive validation across 8 viewports + landscape. | `npm run e2e:responsive` · code |
| `screenshot-audit.mjs` | one-off | Capture ops + public pages at desktop (1440) and mobile (375). | — |
| `screenshotAuth.mjs` | helper | True only when session landed inside ops app, not the login wall or denial pages. | code |
| `staff-regression-check.mjs` | one-off | — | — |
| `test-ops-crud.mjs` | helper | Live CRUD smoke test for branches / services / staff_profiles / audit. | code |

## Audits and checks

| Script | Kind | What it does | Named by |
|---|---|---|---|
| `audit-api-auth.mjs` | routine | Audit the /api/* auth boundary. Exits non-zero if a handler is reachable | `npm run audit:api-auth` · docs · code |
| `audit-db-deep.mjs` | routine | READ-ONLY deep audit of the live Hakum database. | `npm run audit:db` · docs · code |
| `audit-rbac-crud.mjs` | one-off | Deep live RBAC + CRUD/edit audit across Super Admin, Admin, Team Lead, Staff, Customer. | — |
| `axe-summary.mjs` | routine | Groups the accessibility (axe) failures of the last page walk by cause, most frequent first, so one shared fix | docs |
| `check-audit-p2.mjs` | helper | Assert P1/P2 audit checklist hardening + P3 prompt stagger / chunks. | code |
| `check-audit-security.mjs` | helper | Security + audit invariants after P0 harden pass. | code |
| `check-busybee-egress.mjs` | routine | Diagnose BusyBee egress for customer reminder SMS. | `npm run sms:egress` · code |
| `check-crm-insights-days.mjs` | one-off | READ-ONLY: CRM Insights "Most profitable days" + Days / Date / Branch filters. | — |
| `check-crm-smart-groups.mjs` | one-off | READ-ONLY: CRM › Smart groups + customer profile modal as the Marketing Lead. | — |
| `check-finance-categories.mjs` | one-off | WRITES then cleans up: Finance categories + vendors CRUD and adding them from the New bill form, | — |
| `check-investor-readonly.mjs` | one-off | READ-ONLY: Investor accounts in the browser. | — |
| `check-live-queue-path.mjs` | routine | — | `npm run check:live-queue` |
| `check-opslead-crm-notes.mjs` | one-off | READ-ONLY: Operations Lead shell (no Floor Board, Queue home, CRM view only) and CRM ticket notes. | — |
| `check-planner-tabs.mjs` | one-off | READ-ONLY: opens every Planner tab (and its sub-tabs) as each role that can see the Planner. | — |
| `check-planning.mjs` | routine | Invariants for planning board wiring. | `npm run check:planning` |
| `check-portal-actions.mjs` | routine | Self-check: customer portal mutate action routing (no network, no database). | `npm run check:portal` |
| `check-pos-sheet-history.mjs` | one-off | READ-ONLY: POS > Sheet history as the Branch Admin. | — |
| `check-sales-queue-crm.mjs` | one-off | READ-ONLY: Sales persona on Queue + CRM. | — |
| `check-sheet-ui.mjs` | routine | READ-ONLY: does the Finance Daily-sheets screen show the numbers the database | `npm run check:sheet-ui` · code |
| `check-user-settings-auth.mjs` | routine | Assert auth reset is Supabase-only; BusyBee stays on transactional notify. | `npm run check:settings-auth` |

## Data: seed, import, generate, sync

| Script | Kind | What it does | Named by |
|---|---|---|---|
| `apply-size-diff-from-dump.mjs` | one-off | Build UPDATE SQL for rows where live dump differs from seed chart. | — |
| `clean-test-day.mjs` | routine | After a whole test day (e2e/live/full-day.spec.js): remove the QA crew's pay line and ranking rows it left, so the | docs · code |
| `diff-vehicle-sizes.mjs` | one-off | Diff live catalog vs seed and print UPDATE SQL batches. | — |
| `gen-vehicle-catalog-size-sql.mjs` | one-off | — | — |
| `gen-vehicle-catalog-sql.mjs` | one-off | — | — |
| `gen-vehicle-size-resync.mjs` | one-off | Write + optionally print vehicle size resync migration. | — |
| `import-ceramic-coatings.mjs` | helper | Import historical ceramic coating bookings into vehicle_maintenance_schedules. | code |
| `new-qa-key.mjs` | routine | Make a new private QA key for one-click demo sign-in on the Vercel test link (D-081). | `npm run qa:newkey` |
| `push-audit-events.mjs` | helper | PUSH_AUDIT event matrix (used by e2e-push-real.mjs with PUSH_AUDIT=1). | code |
| `seed-audit-data.mjs` | helper | Seed / dry-run multi-branch audit data (Bacoor + Imus). | code |
| `seed-branch-stock.sql` | one-off | Ops cutover: seed resellable SKU stock per branch (POS fail-closed without rows). | — |
| `seed-complete-workflows.mjs` | one-off | Completes the 18-month calendar, live Today (2026-11-18) floor/attendance/queue/detailing | — |
| `seed-floor-accounts.mjs` | helper | Seed BossMich, Admin, Team Lead, Sales, staff, and demo customer with known passwords. | code |
| `seed-full-timeline.mjs` | helper | June 2025 – November 2026 Full-System Seed CLI (18 months, all 11 staff roles + customer). | code |
| `seed-september-2026.mjs` | helper | September 2026 test data for Bacoor + Batangas (completed cars, bookings, maintenance, attendance, | code |
| `seed-vehicle-catalog.mjs` | one-off | Seed vehicle_catalog from PH_VEHICLE_CATALOG (service role). | — |
| `set-sms-shop-gate.mjs` | one-off | Set shop-wide SMS kill switch (app_settings.sms_notifications). | — |
| `split-size-updates.mjs` | one-off | — | — |
| `sync-real-staff.mjs` | one-off | — | — |

## Documents and exports

| Script | Kind | What it does | Named by |
|---|---|---|---|
| `build-hakum-map.mjs` | helper | Builds docs/architecture/hakum-workflow-database.html — the owner-facing | code |
| `build-michi-changes-pdf.py` | one-off | One-shot: Sir Michi changes + live routes PDF. Run: python scripts/build-michi-changes-pdf.py""" | — |
| `build-owner-user-stories.mjs` | one-off | Alias — use: npm run generate:owner-stories | — |
| `build-sir-michi-questions-pdf.py` | one-off | Plain-language questions for Sir Michi. Run: python scripts/build-sir-michi-questions-pdf.py""" | — |
| `build-sir-questions-pdf.py` | one-off | Plain-language questions for Sir Michi. Run: python scripts/build-sir-questions-pdf.py""" | — |
| `export-flowcharts-pdf.mjs` | routine | Export docs/POS and docs/PAYROLL flowchart HTML to PDF (Chromium print). | `npm run generate:flowcharts-pdf` |
| `export-user-stories-pdf.mjs` | routine | Export docs/user-stories/USER-STORIES-OWNER.html → .pdf (stories only). | `npm run generate:owner-stories` · code |
| `generate-brand-meta-assets.mjs` | routine | — | `npm run generate:brand-meta` |
| `generate-graphify-full-dumps.py` | one-off | -*- coding: utf-8 -*- | — |
| `generate-owner-stories.py` | helper | Generate owner-facing tabbed HTML (stories only, no flowcharts).""" | code |
| `prerender-seo.mjs` | routine | — | `npm run build` · docs |
| `verify-owner-pdf-charts.mjs` | one-off | Smoke-check: reopen slim HTML, confirm Mermaid produced SVGs (same gate as PDF). | — |
| `verify-owner-stories.mjs` | routine | Verify owner pack: HTML has all role/page tabs, no mermaid, PDF exists. | `npm run verify:owner-stories` |

## QA helpers (scripts/qa)

| Script | Kind | What it does | Named by |
|---|---|---|---|
| `qa/authSignupProbe.mjs` | helper | Pure verdict for the open sign-up check (tests/authSignupProbe.test.js). | code |
| `qa/capture-team-lead-full-journey.mjs` | one-off | — | — |
| `qa/capture-team-lead-queue-responsive.mjs` | one-off | — | — |
| `qa/check-realtime-publication.mjs` | routine | Read-only: does the app's list of live tables (src/lib/realtimeTables.js) match the database's | docs · code |
| `qa/cleanTestDay.mjs` | helper | Removes what a whole test day (e2e/live/full-day.spec.js) leaves in money and ranking tables for the QA accounts: | code |
| `qa/clockInProof.mjs` | helper | Judges the answer of scripts/prove-clock-in.mjs (E06). Pure: no network, so it is unit tested. | code |
| `qa/concurrencyProof.mjs` | helper | Judges the answers of scripts/prove-concurrency.mjs (many people at the same moment). Pure: no network. | code |
| `qa/customerReadsProof.mjs` | helper | Pure parts of scripts/prove-customer-reads.mjs (tests/customerReadsProof.test.js). | code |
| `qa/envProbe.mjs` | helper | Pure helpers for `npm run probe:envs` (scripts/probe-environments.mjs). No network here, so they are unit-tested. | code |
| `qa/fixtureScope.mjs` | helper | A shared test date is never proof that a row belongs to this UAT run. | code |
| `qa/flowContractsProof.mjs` | helper | Pure parts of scripts/prove-flow-contracts.mjs (tests/flowContractsProof.test.js). | code |
| `qa/frontend-write-policy-audit.mjs` | routine | Read-only: match every table the frontend writes to against its row-level security policies on production. | docs · code |
| `qa/nextSteps.mjs` | helper | Builds the "next steps" report from the three trackers in docs/system: | code |
| `qa/prove-assistant-owner-parity.mjs` | routine | Live proof that assistant owners have the Owner's access (owner decision 28 Dec 2026), with nothing saved. | docs · code |
| `qa/prove-branch-settings-write.mjs` | routine | D-094 live proof, reversible. Signs in QA accounts (no password, like /api/demo-login) and sends the same | docs · code |
| `qa/prove-sale-void.mjs` | routine | D-036 live proof of Void sale, with nothing saved. Runs on production in ONE transaction that always ends in an | docs |
| `qa/prove-sensitive-change-audit.mjs` | routine | Live proof of the change audit (D-105, 20261228140000_sensitive_change_audit.sql), with nothing saved. | docs |
| `qa/qaFootprint.mjs` | helper | Pure parts of the QA footprint probe (tests/qaFootprintProbe.test.js). | code |
| `qa/readiness.mjs` | routine | The "is the live system healthy?" checks behind `npm run ready` (tests/readinessRun.test.js). | docs · code |
| `qa/record-migration-history.mjs` | routine | D-089: record migrations that are already live in supabase_migrations.schema_migrations, like | docs |
| `qa/rpcGuardProof.mjs` | helper | Pure parts of scripts/prove-rpc-guards.mjs (tests/rpcGuardProof.test.js). | code |
| `qa/vitalBudgets.mjs` | helper | — | code |

## Other

| Script | Kind | What it does | Named by |
|---|---|---|---|
| `_daily-sheet-live-smoke.mjs` | one-off | global document, location, window, HTMLAnchorElement | — |
| `_daily-sheet-sql-check.mjs` | one-off | Runs supabase/migrations/20261001090000_daily_sheet.sql on an in-memory Postgres (PGlite) with | — |
| `_daily-sheet-walk.mjs` | one-off | global document, location | — |
| `_dead-button-crawl.mjs` | one-off | Dead-button crawl: every persona → every sidebar page → click each visible button in <main>. | — |
| `_diag-bleed.mjs` | one-off | — | — |
| `_easy-login-check.mjs` | one-off | global document, location | — |
| `_eleven-pos-voice-sample.mjs` | one-off | Speak the real POS voiceline through ElevenLabs (station-style woman) and save MP3. | — |
| `_finance-deep-shots.mjs` | one-off | Finance + Reports deep screenshot pack (analysis only, non-destructive). | — |
| `_gen-role-matrix.mjs` | one-off | One-shot: regenerate docs/audits/2026-09-role-qa/MATRIX.md from permissions.js | — |
| `_gen-role-sheets.mjs` | one-off | Generate docs/audits/2026-09-role-qa/roles/*.md from tmp-role-matrix.json | — |
| `_hakum-map-shots.mjs` | one-off | global document, location | — |
| `_ops-pages-shots.mjs` | one-off | global document, window, location | — |
| `_pos-combined-check.mjs` | one-off | global document, window, location | — |
| `_pos-deep-shots.mjs` | one-off | POS deep screenshot pack (analysis only, non-destructive). | — |
| `_pos-voice-ai-compare.mjs` | one-off | Same POS voiceline → ElevenLabs + Gemini (female station-style) into e2e-evidence/pos-voice/ | — |
| `_pos-voice-check.mjs` | one-off | global document, window, location, speechSynthesis, SpeechSynthesisUtterance | — |
| `_september-shots.mjs` | one-off | global document, window, location, HTMLInputElement | — |
| `_tl-responsive-validation.mjs` | one-off | global document, window, location, getComputedStyle | — |
| `notify-maintenance-due.mjs` | helper | Mark due ceramic / PPF paint-maintenance rows and send push/SMS reminders. | code |
| `ops-admin-daily-ops.mjs` | routine | Ops integrity check for admin daily-ops plan (no redesign). | `npm run ops:daily-ops` |
| `smoke-busybee.mjs` | routine | Live BusyBee probe — requires .env credentials. | `npm run sms:handset` · docs · code |
| `smoke-pos-handoff.mjs` | one-off | — | — |
| `verify-sales-summary-rls.mjs` | one-off | Isolated PostgreSQL WASM regression. PGLITE_MODULE points at an external tool install. | — |
| `verify-september-2026.mjs` | helper | Accuracy check for the September 2026 seed (read-only). Compares the database against: | code |
| `verify-vehicle-catalog-parity.mjs` | one-off | Live parity check: anon-readable vehicle_catalog vs seed catalog size. | — |
