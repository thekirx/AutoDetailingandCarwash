# Coverage gaps: what the tests do not reach

Hand-kept, unlike the generated [COVERAGE.md](COVERAGE.md). Written from a full scan on **31 Dec 2026**: every route, role, API operation, database function, table, view, storage bucket and source module was compared with every unit, mocked and live test. Update this file when a gap closes.

## What was scanned, and what came back covered

| Layer | Count | How it is covered |
|---|---|---|
| Routes in `src/App.jsx` | 112 | every screen walked per role by `e2e/matrix/page-walk.spec.js` (the route list is read from the router, so a new page cannot be missed) |
| Roles | 11 staff roles, customer, guest | every role in `src/auth/permissions.js` is a persona (`e2e/lib/personas.js`), per branch on live runs; every role held by a real person in `staff_profiles` is on that list |
| API operations | 43 | every one is named by at least one test |
| Database functions | 126 (104 callable by users) + 40 trigger functions | every full-rights function called as a customer, and the data-changing ones as the wrong role: `node scripts/prove-rpc-guards.mjs` (K24) |
| Screen saves no other test reached | 11 functions | proven as the right person on production, rolled back: `node scripts/prove-flow-contracts.mjs` (K26) |
| Tables | 101 | row security on for all; three have it on with no policy (`event_registrations`, `queue_number_counters`, `queue_number_counters_persistent`: only the server or the database itself writes them) |
| Views | 14 | one runs with its owner's rights (`booking_contacts`), with its own row filter; measured per role (K25, D-125) |
| Storage buckets | 6 | private ones have policies, except `pos-announce-clips` (server only) |

## Found by the scan and fixed (31 Dec)

- **D-122** a Branch Admin could archive another branch and switch a coming-soon branch on.
- **D-123** a customer could write audit-log rows.
- **D-124** a stock function anyone signed in could run.
- **D-126** crew could use up a customer's refer-a-friend reward, at any branch.

Each was proven on production in a rolled-back transaction, fixed test-first by a guarded migration with an undo script, applied, and proven again.

## Closed later the same day

- **B-006** the 11 screen saves are now pressed in the mocked browser: `e2e/mock/screen-saves.spec.js` (Branches create, edit with review link, archive; Inventory restock request and transfer; Finance expense report submit and approve; My Tasks acknowledge and mark done; POS save ticket customer; POS refer-a-friend reward claim). Each checks the exact call the button sends, and any other write fails the test.

## Still open

| Gap | Why it matters | Next step | Who |
|---|---|---|---|
| 10 server modules have no unit test: `customerAuthLookup`, `detailingBookingIntake`, `notificationConfigStore`, `notificationDiagnostics`, `notificationTemplatesDb`, `notifyOpsFormApi`, `publicPlateLookup`, `referralProgram`, `referralStaff`, `vapidConfig` | several are reached through API tests by handler name, not imported directly | add focused tests when each is next changed | Claude |
| 29 `src/lib` modules have no unit test, among them money and access paths: `saleVoidApi`, `financeOwnerClient`, `authToken`, `customerPortalClient`, `posTicketCustomerApi`, `pointsShopClient` | thin clients over tested server code, but a wrong field name would only show in a browser | the POS ticket-customer and Finance expense calls are now pressed in the mocked browser (B-006); add unit tests when each is next changed | Claude |
| 11 database functions nothing calls (`get_my_queue_work`, `get_branch_throughput`, `get_public_queue_numbers`, `set_branch_hours`, `reactivate_branch` from the app, `current_user_branch_slug(s)`, `can_view_queue_branch`, `can_edit_queue_branch`, `sync_product_stock_group`) and an unused table (`event_registrations`) | dead code is surface; each is guarded, and the anon one returns only public queue numbers | B-007 | Claude (drop needs a migration) |
| Crew "Mark in progress" never shows: the Team Lead's assignment starts jobs `active`, and the button is for `pending` jobs | not broken, dead | B-007 | Claude |
| The POS hides the refer-a-friend reward from Branch Admins (PosPage: `!branchAdmin`), while the database lets a Branch Admin claim one at their own branch (D-126) | not a leak (the database is the stricter check that matters); only a question of who should ring it up | decide whether Branch Admins should see it at POS | owner |
| Who reads customer phones: Team Leads, Branch Admins and Marketing at any branch read every branch's customers | privacy choice | D-125 | owner |
| Customer online booking from the customer app, live | your test customer has no login, so the live runs use the staff path | create a customer test login | owner (a yes) |
| Real phones: GPS, push, text delivery to a handset | no tool stands in for a phone | G10, D-053, D-070 | owner |
| Reminder jobs by hand on production | they text every due customer | H10, needs a staging copy | owner |
| Main domain signed in | the test sign-in needs you once | K10, `npm run e2e:signin` | owner |
| Advisor: leaked-password protection off | an Auth setting | owner | owner |
| Advisor: 67 unused indexes, 3 tables with overlapping policies | speed, not safety | review with real traffic numbers | Claude |
