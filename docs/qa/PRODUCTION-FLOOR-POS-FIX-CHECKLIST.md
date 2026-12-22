# Production Floor and POS Fix Checklist

**Status:** Local code and production database fixes are ready for owner deployment and live verification
**Reference:** [Legacy Bacoor ticketing](https://hkm-bacoor.vercel.app/)

## Reported issues and acceptance criteria

### POS

- [x] A ticket appears once in **Waiting to pay** after the floor sends it to payment. Pending handoffs have a unique booking key, and the POS now defensively deduplicates repeated response rows by booking ID; the fixture regression reproduced and verified this case. Production currently reports zero duplicate pending handoffs.
- [x] Only tickets in the payment-ready state appear in POS; assignment or active-work stages do not appear.
- [x] A cashier can add active catalog services and packages to an open ticket, with checkout validating the original ticket lines, add-on prices, and combined total.
- [x] Repeated handoff requests reuse the pending handoff; already paid handoffs remain closed.

### Team Planner

- [x] Replace the truncated **Team P** label with **Team Planner** everywhere staff see this navigation item.

### Detailing

- [x] A booking is rendered once per booking ID, even if the queue source repeats a row; duplicate copies do not inflate the service label or visit total, and distinct services in the same visit remain visible. Production view checks found no duplicate IDs at inspection time.
- [x] A booking appears in POS only after the team lead sends it to payment, not while it is awaiting crew assignment.
- [x] Legitimate separate bookings and service lines remain distinct; deduplication uses booking/visit identity, not plate or customer alone.

### Carwash Queue

- [x] Remove the year from the public Shop TV queue clock date; the staff Team Lead queue has date filters but no separate year-bearing header.
- [x] An active job cannot start without the required present crew; the card clearly shows crew or a recovery action.
- [x] Keep the current cards but simplify the workflow using the legacy queue as a reference: plate, service, crew, status, and one obvious next step.
- [x] Queue controls and empty, loading, and error states are understandable on small screens; the operations queue passed the responsive overflow matrix.

### Points and Vouchers

- [x] Customers can spend points themselves in the customer Points Shop by selecting an eligible in-stock item, pickup branch, and size; the server-side redemption validates stock and points and records the pickup.
- [x] Authorized branch staff can see branch-scoped pickups, verify the customer’s pickup code, and hand over an item. Expired uncollected claims return points and stock; staff screens mask the actual pickup code.
- [x] Customers can claim the birthday wash from their account on their birthday and enter or apply an active promo voucher to an eligible booking. Voucher windows, service scope, use limits, and per-customer limits are checked.
- [x] Super Admin and Assistant Super Admin roles create/manage promo vouchers (Investors are view-only). Customers enter or select an issued code and can apply it to an eligible booking; Team Leads, Branch Admins, and BossMich/office roles can apply eligible vouchers through queue or POS flows, and checkout consumes the use.
- [ ] Owner verifies one real points redemption/pickup and one real voucher booking or POS use after deploying the frontend. Avoid synthetic payment transactions.

## Implementation notes

- Use the owner's real production database for verification; do not create or use a UAT database. Connected Supabase inventory shows one active project, `AutoDetailandCarwash` (`lybxhpzzqqyqswvuwpxv`), with only the production `main` branch and no separate UAT project/branch to delete. An unrelated project is inactive and must not be deleted. On 2026-12-18 (Manila time), read-only aggregate counts found 10 active customer-visible points items stocked at one or more branches, and 2 active promo vouchers within their configured date/use-count windows (the count does not account for temporary voucher holds). The production database inspection found no duplicate pending handoffs, no pending handoff whose booking was outside `for_payment`, and no active booking without an active crew assignment at inspection time. Those checks do not rule out a transient client-side duplicate or a report-specific record.
- Preserve paid sales, archived rows, branch scope, crew exemptions, promo voucher accounting, and the existing visit-level POS totals.
- Keep database changes in a new migration; never edit an applied migration.
- Legacy workflow reference: [Car Queue Lifecycle](../hakum-legacy-port/02-operations-queue.md). The current Team Lead cards keep the simple Waiting → Start/assign crew → Final check → Send to pay progression, with completed and cancelled work collapsed and search/filters available when needed.

## Implementation map

- POS readiness and catalog add-ons: [PosPage.jsx](../../src/pages/PosPage.jsx), [posSale.js](../../src/lib/posSale.js), and the production-applied [POS add-on migration](../../supabase/migrations/20261218120000_pos_service_addons.sql).
- Team Planner label, exact booking-row deduplication, visit grouping, and year-free Shop TV date: [permissions.js](../../src/auth/permissions.js), [queueLogic.js](../../src/queue/queueLogic.js), and [queueTvBoard.test.js](../../tests/queueTvBoard.test.js).
- Crew visibility and recovery message: [DaylightQueueCard.jsx](../../src/components/ops/DaylightQueueCard.jsx).
- Regression coverage: [posSale.test.js](../../tests/posSale.test.js), [posHandoffVisibility.test.js](../../tests/posHandoffVisibility.test.js), [queueLogic.test.js](../../tests/queueLogic.test.js), [queueTvBoard.test.js](../../tests/queueTvBoard.test.js), and [guardedMigrationContract.test.js](../../tests/guardedMigrationContract.test.js).
- Existing customer/staff rewards flows reviewed: [PointsShop.jsx](../../src/components/customer/PointsShop.jsx), [CustomerVouchersPage.jsx](../../src/pages/CustomerVouchersPage.jsx), [VouchersPage.jsx](../../src/pages/VouchersPage.jsx), [customerPortal.mjs](../../server/customerPortal.mjs), and [pointsShop.mjs](../../server/pointsShop.mjs).

## Owner post-deploy production smoke sequence

Use the deployed frontend with the production database after confirming the `pos_service_addons` migration is applied. Use existing real tickets and customer-authorized activity; never create a synthetic payment or edit loyalty balances directly.

1. **Queue and stage gate:** In the correct branch, confirm an existing waiting/assigned ticket is absent from POS. After its normal transition to **For Payment**, confirm it appears once. Add an active catalog service and package, then confirm the combined total before checkout. Complete payment only for a real customer-authorized sale.
2. **Crew and queue flow:** On the next appropriate real ticket, follow Waiting → assign crew/start → Final check → Send to pay. Confirm active work shows crew; if a legacy active ticket has none, assign crew before continuing. Check the Shop TV date omits the year.
3. **Team Planner:** Confirm the staff navigation label reads **Team Planner**.
4. **Points:** Using an existing customer account with enough points and a stocked item at the chosen branch, claim the item as the customer; have authorized branch staff verify the pickup and complete handover.
5. **Voucher:** Using an owner-approved active voucher and an eligible real booking, verify the code in the customer account, apply it, and confirm the displayed discount and use tracking. Only complete a POS sale when the customer authorizes payment.
6. Record any mismatch and the affected branch/ticket ID in this checklist without copying customer contact details or voucher codes.

## Verification log

| Check | Result |
| --- | --- |
| Implementation | Code and database fixes complete; owner production workflow verification remains |
| Automated checks/build | `npm run build` passed; combined current focused suites: 190 passed, 0 failed (POS, queue, migration, handoff visibility, queue UX, Shop TV, points, and vouchers); responsive matrix: 130 checks, 0 overflow failures; 14 LCP/CLS budgets passed |
| Pre-push regression recheck (2026-12-19) | 3,015/3,015 unit tests, full browser suite 41/41, lint, `npm run check`, production build, and `npm run archify:check` passed; Team Lead queue responsive capture: 10 viewports, zero overflow and zero touch-target failures. POS frontend guard and SQL migration behavior are covered by the unit/contract suite; no live ticket or payment was submitted |
| New isolated whole-system Playwright rerun (2026-12-19) | 54/54 passed across desktop and iPhone 13 emulation. Added a full Team Lead intake and queue lifecycle, duplicate queue-row/card check, and POS regression for duplicate handoffs, in-progress visibility, and one service plus package on the same ticket. Supabase/API writes stay intercepted; this is client integration evidence, not live persistence or payment verification. See [system Playwright report](SYSTEM-PLAYWRIGHT-REPORT.md) |
| Expanded isolated whole-system Playwright rerun (2026-12-19) | 58/58 passed across desktop and iPhone 13 emulation, including 17 staff personas, all configured public/customer/operations routes, queue intake and lifecycle, POS duplicate/add-on behavior, points and voucher claims, and complete customer booking submission with a voucher. `npm test`: 3,015/3,015; lint, production build, Archify check, and graph refresh passed. All Supabase/API writes were intercepted; real database persistence, payment, stock changes, and live voucher consumption remain owner UAT checks. See [system Playwright report](SYSTEM-PLAYWRIGHT-REPORT.md) |
| Expanded regression coverage (2026-12-19) | 64/64 passed across desktop and iPhone 13 emulation. Added a Detailing Board duplicate-source test (one tile per booking), in-progress/no-crew recovery (next action appears only after crew is saved), and a Shop TV no-year date assertion. Lint and `graphify update .` passed. The browser fixtures intercept all writes; payment, persistence, and real stock/voucher effects remain owner UAT checks. See [system Playwright report](SYSTEM-PLAYWRIGHT-REPORT.md) |
| Whole-system browser rerun (2026-12-19) | 66/66 passed across desktop and iPhone 13 emulation. Added POS payment validation and simulated cash checkout: underpayment blocks Charge, valid cash completes the payment-ready ticket UI, and the test asserts the intercepted paid-sale payload, linked booking/handoff, service line, notification, and voucher-consumption request. All 17 staff personas and configured public/customer/operations routes were exercised. `npm test`: 3,015/3,015; lint and `graphify update .` passed; `git diff --check` passed with only a line-ending notice. Browser fixture writes remain intercepted; live Supabase RPC, payment persistence, receipt, stock and voucher accounting remain owner UAT checks. See [system Playwright report](SYSTEM-PLAYWRIGHT-REPORT.md) |
| Final route and planner-label audit (2026-12-19) | 68/68 passed across desktop and iPhone 13 emulation (34 per profile). Added `/app` and signed-in account not-found coverage, plus an exact full **Team Planner** navigation-label assertion on desktop and through the phone navigation drawer. The POS cash-underpayment and simulated payment journey, queue lifecycle/recovery, points/voucher, booking, duplicate-ticket/tile, and all 17 staff-route matrices passed. `npm test`: 3,015/3,015; lint, Archify check, and graph refresh passed. All browser writes remain intercepted; live Supabase RPC, payment persistence, receipt, stock and voucher accounting remain owner UAT checks. See [system Playwright report](SYSTEM-PLAYWRIGHT-REPORT.md) |
| Production database | Migration applied and function behavior flags verified; one unique handoff per booking is enforced; no separate UAT project/branch exists to delete |
| Production workflow verification | Read-only checks: zero duplicate handoff booking groups, zero pending handoffs outside `for_payment`, zero duplicate booking IDs in the queue view, zero same-service open detailing duplicates, zero in-progress jobs without active crew |
| Automated rewards/voucher checks | 32 tests passed across points-shop rules, server authorization, migration contract, customer birthday claim, voucher validation/application, and Rewards hub access |
| Owner production workflow | Pending after owner deploy: verify a real ticket appears once in Waiting to pay, add-on services/packages reach checkout correctly, queue assignment/status transitions, one points redemption/pickup, and one voucher use. No synthetic charge was created |
| Deployment | Per owner direction, frontend changes remain local; no deployment was initiated. A read-only check of `www.hakumautocare.com` on 2026-12-18 found the served POS bundle lacks the `bookings.status` readiness filter and `is_ticket_service` marker present in the local build. The production database migration is already applied; owner deployment is needed before live workflow verification |
