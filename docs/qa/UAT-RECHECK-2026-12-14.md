# Current UAT recheck — 14 December 2026

Current source: `main` at `b5d260e1`, plus the local fixes described here. Built candidate version `mxn7qii9`, built at `2026-12-14T11:53:58.866Z`; available locally at `http://127.0.0.1:4173`. This is a UAT checkpoint, not production sign-off. The December 13 results are historical evidence; they do not replace testing this checkout. No deployment was performed in this review.

## Latest changes reviewed

| Commit | Relevant changes |
| --- | --- |
| `d0b9e0a1` | Earlier QA work, reporting security fix, customer rewards, voucher deep-link review step, zero-total cash checkout, expanded workflow/security runners |
| `49a3f5b2` | Consolidated execution evidence and remaining lanes |
| `9840c429` | Multi-branch cash-advance loading and stable pagination ordering in CRM/finance |
| `b5d260e1` | Critical font preloads, cookie-banner layout stability, interactive UAT and viewport/vitals runners |

## Findings and corrections

1. **Cash advances could report zero debt after a branch lookup outage.** `loadScopedCashAdvanceLedger` swallowed branch lookup errors; the panel also displayed its empty state after an error. Removed the swallowed error and added an inline failure state that suppresses the zero-debt message. A new unit case failed before the helper fix and passes after it. A real browser session with an injected ledger HTTP 503 verifies the visible error and absence of “Nobody still owes a cash advance.”
2. **All-branches POS raised a pickup API 403 for linked customer tickets.** The stronger interactive run reproduced `/api/points-shop` rejecting `branch_slug: all`. Pickup now receives `saleBranch`, which resolves the active ticket's branch; an unresolved all-branches walk-in does not issue a bogus pickup request. The four-lane workflow passed after the fix, including real checkout and customer ownership assertions.
3. **The new UAT runner had unsafe/weak ownership assumptions.** Cleanup selected every sheet on a fixed historical date even after preflight failure; ticket lookup used only four plate digits; crew selection chose the first available worker. Cleanup now requires exact branch/date/run-tag notes, fails on preflight read errors, uses the full new fixture plate, and assigns only the synthetic crew member. Regression tests prove unrelated and concurrent sheets are excluded.
4. **The previous customer-portal assertion did not prove the paid ticket belonged to the customer.** The runner created a separate unlinked walk-in plate and only opened the customer's portal. It now queues the customer's own newly added car, checks the booking's customer ID, and requires the exact completed booking and sale in that customer's history/purchases.
5. **Cleanup referred to absent schema objects.** `payment_transactions`, `booking_status_history`, and `audit_logs.record_id` do not exist in the current database. Replaced those with the actual transaction/handoff tables and `audit_logs.entity_id`; relevant cleanup errors now fail the run. A failed replay's new unlinked ticket was removed with exact-ID/plate/time guards; subsequent read confirmed zero active residue for it.
6. **Performance evidence could pass without a measurement.** Missing LCP became zero, and unsupported observers were silently ignored. The budget check now requires supported observers and a positive measured LCP. A timed-out loading check is no longer accepted as readiness.

## Fresh evidence

All paths in this table are under `e2e-evidence/uat-2026-12-14/`.

Final interactive acceptance used the built preview. Development-server runs overlapped compilation/HMR reloads during edits; their failed receipts are retained and are not counted as passes. The development server has been stopped; the tested preview remains available on port 4173.

| Check | Current result | Receipt |
| --- | --- | --- |
| Initial current-checkout baseline | 3,008 unit tests pass; lint and build pass | `unit.log`, `lint.log`, `build.log` |
| Expanded unit suite | 3,012 tests pass, zero skipped | `unit-final.log` |
| Cash-advance failure regression | Red before fix; unit green and browser HTTP 503 case pass | `cash-advance-red.log`, `targeted-green.log`, `cash-advance-error.json` |
| Existing browser suite | 41/41 pass | `browser.log` |
| Responsive/performance | 130 viewport checks pass, zero overflow; 14 measured LCP/CLS checks pass | `viewports-and-vitals.json` |
| Architecture and contract/auth checks | Pass; 12 architecture specs valid | `archify.log`, `contracts.log`, `api-auth.log` |
| Reporting security | Real signed-in role comparisons pass; anonymous summary access remains denied | `reporting-roles.log` |
| Stronger interactive workflow | 4/4 lanes pass, no strict API/console/page errors; exact paid ticket and sale are in the same customer's history | `interactive-final.log`, `interactive-final/interactive-uat-suite.json` |
| Final built candidate | Build passes, including PWA and 60 prerendered shells | `build-final.log` |
| Current five-browser sweep | 180/180 pass: 36 checks each in Chromium, Firefox, WebKit, Chrome and Edge, at desktop/mobile widths | `browser-matrix.log`, `browser-matrix/results.json` |
| Dependency audit | Four moderate build-tool findings; zero high/critical. No forced dependency downgrade applied. | `dependency-audit.json` |

## UAT data and unfinished acceptance

- The same existing Free-plan Supabase project is used. No paid branch, plan change or new database was created. No schema change was applied in this review.
- Final workflow cleanup was independently checked in Supabase: the fixture sale, active ticket, handoff, sheet and Auth users were gone. One loyalty ledger row needed a bounded follow-up delete; it is now gone and future cleanup includes that table. The related transaction is archived (`0` active), reflecting the existing archive policy. Retained archived records are not counted as physical deletions.
- Final post-run catalog counts: zero active QA customers, zero active QA crew, zero newly created fixture Auth users, zero disposable sheets; anonymous financial-summary access remains denied.
- Preflight found zero active `qa-%@example.invalid` customers and zero `QA POINTS` products, but **75 archived QA customer profiles** already existed. Archived profiles are retained by the application's archive trigger. They must not be described as physical deletion or zero total fixture residue. New run receipts track exact fixture IDs; old archived test data is not purged by a broad name match.
- The acceptance plan's midnight/concurrency, holidays/geofence failure, mid-session grants, offline/slow-network, SMTP delivery and exhaustive action-state cases remain open wherever there is no direct evidence. They are not made optional by calling the broad route sweep complete.
- Physical iOS/Android installed-PWA push and actual SMS handset receipt remain manual acceptance. Desktop browser emulation does not prove physical device behavior. Clean-slate Supabase migration replay remains unverified without the required local infrastructure or isolated database.
- The UAT owner still needs to accept the business workflows and decide the final pre-launch test-data cleanup. New local fixes need their own UAT deployment before hosted sign-off; this review does not claim they are already deployed.
