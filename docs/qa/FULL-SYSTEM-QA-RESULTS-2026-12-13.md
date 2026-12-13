# Full-system QA execution — 13 December 2026

Status: **In progress. Release completion is not established.** Branch `main`, source baseline `ae4b6004` plus local changes. Times use Asia/Manila. This records execution of [the full checklist](FULL-SYSTEM-QA-PLAN-2026-12-12.md); a passing baseline does not close a whole workflow case.

## Evidence recorded

| Check | Observed result | Evidence |
| --- | --- | --- |
| Initial unit baseline | 3,001 tests passed, 646 suites, zero skipped | `e2e-evidence/qa-2026-12-13/unit.log` |
| Unit suite after migration guard and accessibility edits | 3,004 tests passed, 646 suites, zero skipped | `e2e-evidence/qa-2026-12-13/unit-after-fixes.log` |
| Initial lint and production build | Pass; 60 prerendered shells and PWA worker generated | `lint.log`, `build.log` in the evidence directory |
| Lint after changes | Pass | `lint-after-fixes.log` |
| Build after accessibility fixes | Pass; 60 prerendered shells and PWA generated | `build-after-fixes.log` |
| Existing Chromium browser suite | 41 tests passed, zero skipped | `browser.log` |
| Browser rerun after product edits | Final full suite: 41/41 passed. An earlier run sampled hero opacity during animation; corrected test waits for the same final opacity and also passed five consecutive reruns. | `browser-after-fixes.log`, `hero-repeat.log`, `browser-final.log` |
| Existing role smoke | 52/52 checks passed, including staff/customer allow and deny routes; this is navigation coverage, not every action | `role-qa.log`; `e2e-evidence/role-qa/summary.json` |
| Contract self-checks and API auth audit | Pass; source audit explicitly does not establish row scoping at runtime | `contracts.log`, `api-auth-audit.log` |
| Live development API credential refusals | Eight protected GET cases passed for anonymous/invalid credentials, plus public referral response restricted to the settings envelope | `api-read-auth.log`, `api-read-auth.json`; [runner](../../scripts/qa-api-read-auth.mjs) |
| Architecture check | 12 specs valid; platform HTML provenance verified | `archify.log` |
| Sales-summary security regression | Reproduced old anonymous/cross-branch leak, then verified anonymous denial, sample-policy customer denial and branch filtering, global totals parity, replay and missing-RLS refusal | `sales-summary-rls.log`; [runner](../../scripts/verify-sales-summary-rls.mjs). Isolated PGlite engine with sample sales RLS, not full migration replay or hosted-role proof. |
| Live reporting-role security fix | Migration `20261213034925` applied successfully. Real Auth/PostgREST reads for 18 signed-in personas now match their own RLS-scoped sales counts and totals on a nonempty fixture day; anonymous read is denied. Includes owner, Lucy, Robert, two branch admins/TLs/investors, three crew, operations, sales, marketing, detailer, video and customer. | `sales-summary-roles-before.json`, `sales-summary-roles-after.json`; [runner](../../scripts/qa-sales-summary-roles.mjs). Original empty-day preflight correctly refused to count as proof. |
| Live points RPC transaction | Pass: debit, stock decrement, one ledger row, insufficient points/out-of-stock/branch/size refusal. Failed calls did not consume points or create redemptions. Transaction rolled back; separate query found zero fixture customers. | [Executed SQL](../../scripts/qa-points-rollback.sql); Supabase MCP execution result in this thread. Service-side SQL, not customer UI E2E. |
| Live birthday RPC transaction | Pass: own code, wrong code, cross-customer denial and repeat-use denial. Transaction rolled back. | [Executed SQL](../../scripts/qa-birthday-rollback.sql); Supabase MCP execution result in this thread. JWT identity simulated in SQL; portal date gate, Auth session and paid POS flow remain unverified. |
| Live promo voucher RPC transaction | Pass: staff 10% discount math, inactive/expired/future refusal, non-staff refusal, POS consume and retry idempotency; one redemption and one use. Transaction rolled back. | [Executed SQL](../../scripts/qa-vouchers-rollback.sql); Supabase MCP execution result in this thread. Staff identity simulated in SQL; customer booking UI remains open. |
| Fixture cleanup query | Zero fixture customers, products or vouchers remained | Supabase MCP result following all three rollback suites |
| Daily Sheet RPC transaction | Pass: draft, submit, independent cash expectation, branch-admin self-approval refusal, owner approve, single expense posting, repeated approval no-op, reopen removes paid posting. All writes rolled back; separate query found zero fixture sheets/expenses. | [Executed SQL](../../scripts/qa-daily-sheet-rollback.sql); Supabase MCP receipt in this thread. Identity simulation in SQL; UI, ordinary Auth session, salary and cash-advance variants remain separate lanes. |
| Chromium, Firefox, WebKit, Chrome, Edge desktop/mobile smoke | 180/180 final route checks passed: 18 paths × 2 widths × 5 browsers. Firefox used fresh pages after four interrupted navigations in its initial shared-page run. | [Runner](../../scripts/qa-browser-matrix.mjs); final combined receipt `browser-matrix-final.json`, sourced from `browser-matrix-after-fixes/` (Chromium/WebKit), `firefox-isolated-pages/`, `branded-browser-matrix/`. Preserve initial failures. |
| Dependency audit | Four moderate findings in the Workbox/glob/minimatch build-tool chain, zero high/critical. Audit suggests a plugin downgrade; no forced downgrade performed. Remediation review remains open. | `dependency-audit.json` |

Paths without a full prefix above are under `e2e-evidence/qa-2026-12-13/`. Logs in that directory may be ignored by Git; preserve them when handing off the workstation run.

## Confirmed findings and changes

1. **High — Financial summary exposure fixed in the live database.** Anonymous reads previously returned 676 summary rows, and ordinary Auth sessions reproduced cross-scope exposure. Applied [forward migration](../../supabase/migrations/20261213034925_daily_sales_summary_invoker.sql), preserving projection/formulas and existing sales rows. Catalog confirms `security_invoker=true`, anonymous SELECT removed, authenticated SELECT retained. All 18 signed-in personas matched their own allowed sales counts/totals after the change, and anonymous PostgREST reads were denied. The local filename matches the version generated by Supabase MCP. Review of the underlying sales policy's business role expectations remains an independent checklist lane.
2. **Accessibility — Auth shell lacked a main landmark.** Changed its outer wrapper to `main`, preserving classes and children. Verified in the rebuilt desktop/mobile browser matrix.
3. **Accessibility — PPF detail route lacked an H1.** Added a screen-reader heading on the detail route; the shared homepage section retains its H2. Verified in the rebuilt desktop/mobile browser matrix.
4. **Harness correction.** A generic substring error detector matched the normal contact-card label “Something went wrong?”. Narrowed the detector to error headings. Preserve the first-run failures as diagnosis evidence; do not count them as product crashes.
5. **Harness timing/isolation.** Browser routes now receive a new page per case to prevent previous-page navigation from overlapping a new case. The hero fallback test waits for the reveal's final visible state instead of assuming network idle means animations ended. All original final-state assertions remain active.

## Environment and remaining work

- Connected Supabase project is the existing live project, now at migration `20261213034925` (previous baseline: 322 entries through `20261206100000`). Organization is Free. There are no development branches. A requested temporary branch was rejected by Supabase because branching requires Pro. No branch was created and no paid plan change was made. A separate project has not been created.
- Docker, local Supabase CLI and an installed WSL distribution were not available. PGlite verifies selected PostgreSQL behavior; it does not substitute for Supabase Auth, PostgREST, Storage, Realtime or a fresh full-schema replay.
- Preserve the full checklist scope: complete seeded booking/POS/Daily Sheet money flows, refunds/races, customer points claim → staff pickup → expiry, birthday eligibility → POS, customer/admin promo voucher paths, referral qualification, ordinary-session API/RLS denials, storage, notifications, hosted environments and cleanup proof. Existing production-era mutation scripts must be adapted to bounded fixtures before use.
- Browser matrix currently covers 18 routes and two viewport widths on three engines. It does not prove all 114 route declarations, all actions, real Android/iOS hardware, installed PWA push or physical handset delivery. Those lanes remain open.
- Supabase security advisors also flag `booking_contacts`, executable definer functions, policy-free internal tables and disabled leaked-password protection. Advisor warnings are triage input; intentional public RPCs and scoped contact views need individual review before changing grants.
- No test notification sends were requested. No existing customer or operational rows were intentionally changed by the rollback SQL checks. Role smoke uses existing demo sign-ins and navigation.

Next action: complete ordinary-session reward/voucher and money-path coverage with bounded fixtures, validate reporting-role parity for the prepared sales-summary migration, and continue the remaining checklist actions. Five-browser route checks are complete for the stated 18-route/two-width scope; full system sign-off remains open.
