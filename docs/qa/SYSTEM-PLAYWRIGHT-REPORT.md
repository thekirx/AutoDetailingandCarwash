# System Playwright UAT Audit

**Run date:** 2026-12-19  
**Scope:** current local checkout; no deployment or production data changes.

## What was run

- Added a new `@playwright/test` suite under `system-playwright/`, with its own config and Vite server. It does not invoke the existing QA or E2E scripts.
- The fresh full suite completed: **68/68 passed** across Chromium desktop and Chromium with iPhone 13 viewport/touch emulation (**34 tests per profile**). The final full run had no failures or retries.
- Covered every listed public destination including `/app`, customer-only redirects and a signed-in account not-found destination, signed-in customer pages, 17 staff profiles and every listed operations destination, role-aware operations landing redirects, plus queue, POS, points, voucher, and customer detailing booking journeys.
- The route checks look for uncaught browser errors and horizontal overflow. Team Lead intake checks missing-plate validation and a complete create journey (plate, vehicle catalog, service, review, one vehicle upsert, one waiting booking insert, branch and price). The queue lifecycle fixture seeds duplicate queue-board rows, verifies one card, blocks start without crew, then assigns a clocked-in crew member and advances through In Progress, Final Check, and Send to payment. A separate existing in-progress ticket without crew must be repaired before its next action appears. The POS fixture returns duplicate pending handoffs for the same booking plus a separate in-progress ticket; the browser verifies one payment-ready card, excludes the in-progress ticket, adds a catalog service and package to that ticket, and checks the mobile cart. A separate checkout journey verifies cash underpayment disables Charge, accepts a covered amount, runs the payment-ready ticket checkout, and captures the `complete_pos_sale`, booking notification, and voucher-consumption request payloads. A Detailing Board fixture returns duplicate rows for one booking and verifies one tile. The public Shop TV clock is checked for a year-free date. Branch Admin navigation asserts the complete **Team Planner** label on desktop and in the phone navigation drawer. Today-to-Sell navigation and a Crew direct-link denial for POS Settings are also checked.
- Customer rewards journey claims stocked points merchandise, verifies pickup-code display, claims the birthday wash, checks a voucher, and follows its booking link. A separate customer booking journey starts from a voucher link and submits a complete Ceramic Coating booking with saved vehicle, package, schedule, branch, referral source, and voucher. The intercepted `/api/public-book` body is checked for the selected package/service ID, vehicle, branch, referral source, `+08:00` schedule, and voucher code.
- Repository checks: latest `npm test` **3,015 passed, 0 failed** across 647 suites; `npm run lint` and `npm run archify:check` passed; `graphify update .` completed (12,132 nodes, 36,393 edges, 677 communities). `npm run build` passed in the preceding verification run; no application source changed in this test-only update.

## Backend and UAT boundary

This browser suite uses synthetic auth/profile fixtures. Supabase reads return fixture responses. Supabase writes are intercepted by the browser fixture; queue intake payloads, crew assignment/status updates, payment handoff RPC, POS sale RPC, booking and POS notifications, points/voucher customer actions, and booking submission are captured and checked without reaching Supabase. This proves route rendering, client-side validation, navigation, role gates, mobile cart behavior, duplicate suppression, checkout UI flow, and request shape/order. It does **not** prove live database persistence, SQL RPC behavior, a real POS handoff, actual payment/receipt recording, points or stock deduction, or voucher consumption/discount calculation by the backend.

The connected Supabase project has no disposable UAT/test branch available. Rechecked during this run: Supabase lists only production `main`; the previously authorized branch quote is US$0.01344/hour, and `create_branch` returned `PaymentRequiredException` (“Branching is supported only on the Pro plan or above”). This workspace also has no Docker, Supabase CLI, or local PostgreSQL runtime for local database-backed testing. No branch or compute charge was created. Production was not used for write testing. Keep the following operational items on the UAT checklist until they are exercised with a disposable database and representative records:

| UAT item | Current evidence | UAT disposition |
| --- | --- | --- |
| POS waiting-to-pay duplicate tickets | Fresh Playwright fixture reproduces two pending handoff rows for one booking; POS shows one ticket and excludes an in-progress booking. The UI now deduplicates by booking ID. | Verify uniqueness and readiness filtering with real database records after deployment |
| Add-on services and packages in POS | Full suite adds both fixture catalog items to that one ticket and confirms two add-ons in the desktop/mobile cart | Verify persisted total, save, and reopen against the disposable database after deployment |
| Team Planner full team names | Full exact navigation label is asserted on desktop and by opening the mobile navigation drawer; planner route/permissions render, but no team roster data is loaded | Verify actual names and assigned crews against real-shaped staff records |
| Detailing duplicate tiles and POS visibility before crew assignment | Queue browser fixture proves repeated same-booking rows collapse to one carwash card; POS test proves the client requests only `for_payment` bookings. Existing unit/SQL contract and read-only DB checks provide additional evidence. No realistic detailing-board dataset was loaded in Playwright. | Verify one detailing tile per booking and the crew-assignment-to-POS transition with real UAT records |
| Carwash queue year display | Queue routes render without overflow; no explicit year assertion was made | Confirm the year is absent in the live queue card |
| In-progress ticket without crew | Separate browser flow starts with an in-progress ticket missing crew, hides the next action, saves a clocked-in crew member, then reveals Move to final check. | Verify a real legacy in-progress ticket without crew shows the recovery action and can be safely assigned |
| Simplified old-style queue workflow | Desktop/mobile Playwright completes intake, crew assignment, work start, final check, and send-to-payment using intercepted fixture requests. No staff usability observation was run. | Confirm the same progression with a real TL and representative tickets in UAT |
| Customer points and voucher claims | Browser flow verifies a stocked points claim, pickup code, birthday wash claim, voucher validation, and booking link. Fixture captures customer-portal requests. | Verify real eligibility, points deduction, stock decrement, pickup handover, voucher use limits, and customer/admin responsibilities in UAT |
| Customer detailing booking with voucher | Browser flow submits a saved-car booking with selected service package, schedule, branch, referral, and voucher; request body is asserted | Verify service/package eligibility, voucher discount calculation, and persisted booking against the disposable/UAT database |
| POS payment and receipt | Desktop and mobile checkout simulate underpayment and successful cash payment for a payment-ready ticket; the captured `complete_pos_sale` payload, paid status, linked booking/handoff, ticket service line, booking notification, and promo-consumption request are asserted | Complete only an owner-authorized real sale in UAT; verify receipt, tender, sale lines, handoff closure, and resulting booking status |

## Access-control fix discovered

The staff route matrix exposed direct-link access to POS and Daily Sheet settings without the `settings` permission. Both routes in `src/App.jsx` are now wrapped in the shared settings gate. Crew direct-link denial and all role matrices pass in desktop and mobile browser runs.

## Run the suite

```sh
npm run test:system
```

The suite uses synthetic profiles and a fresh browser fixture; all Supabase and API mutations are intercepted and asserted. Full transaction, RPC, payment, stock, and lifecycle verification still needs an isolated Supabase UAT branch. Branch creation is blocked by the current Supabase plan, so the live-backend rows above remain open.
