# Hakum Auto Care — Revision & QA Checklist

> Status on 2 Dec 2026: **8 of 33 ticked** (live `8dc2d66c` on Vercel, live DB migrations through `20261202100000` `handoff_fixes`). Tick an item only after it passes end-to-end live write verification on the deployed app and database.
> Live deployed on `8dc2d66c` + `20261202100000`: POS itemized promo breakdown (`summarizePosBreakdown`), mocked `pushAuth` test seam, General-only `Polish`/`1-Step`/`3-Steps`, History status-only links, Crew Floor removal, Ops Lead `Assign to branch` & `Employees` (`attendance_staff_directory`), `Restricted` contact label, Final Checking detailing outcome capture, finished car-size reason requirement, mobile sidebar portal Daylight fix, multi-service payment isolation, and single `queue_events` on override.
> From now on, every new `bookings` column needs its own `SELECT` grant (see `20261201101000`).
> Being live doesn't complete an item. An unticked item still needs interactive live E2E write verification or final design sign-off.
> Waiting on others: final menu design across roles (`1.1`, `1.4`). Product/RBAC decisions from the Dec 1 handoff (`Polish` in `General` at `₱2,500–₱4,500`, `Crew Floor` removed, `Ops Lead` branch assignment, Detailing outcome at `Final Checking`) are deployed live on `8dc2d66c` awaiting final interactive sign-off.

## 1. Navigation & UI Cleanup
- [ ] **1.1** Retain only the 6 primary modules (`Floor Insight`, `Carwash Queue`, `Detailing`, `Team P`, `POS`, `Financials`) at top level, with secondary role-allowed pages tucked inside a collapsible `More` group (`OperationsLayout.jsx`). _Verified live on `8dc2d66c` (`820 px` & `1,280 px` + `375/390 px` mobile drawer); remaining: final menu layout sign-off across roles._
- [ ] **1.2** Clean up collapsed 820px rail clipping and double brand logo marks (`src/styles.css`). _Verified live (`8dc2d66c`: `820 px` collapsed = `6` icons, `0` clipping, `e2e-nav-walk.mjs` `39/39` targeted role routes with `0` backend 4xx & full 11-persona `127/127` walk); remaining: confirm secondary pages under `More` against final menu design._
- [ ] **1.3** Remove non-functional buttons and dead links. _Live on `8dc2d66c`: Operations Lead POS hides `Charge`, `Sales`/`Investor` Queue is view-only with `0` openable cards, `Crew Floor` removed, non-contact roles show `Restricted`, `Branch Admin` Detailing shows `View` on finished jobs; remaining: action-by-action live write sign-off across roles._
- [ ] **1.4** Simplify the overall interface while keeping every role's allowed tabs accessible inside `More`. _Screen-reader labels verified (`0` missing aria-labels at `820 px` & `1,280 px`) and mobile drawer Daylight portal fixed (`8dc2d66c`); waiting on final menu sign-off._

## 2. Carwash Queue & Service Workflow
- [ ] **2.1** Retain existing queue system; document exact crew-exempt categories (`CREW_EXEMPT_PAY_CATEGORIES = ['ppf', 'detailing']` shared between `queueLogic.js` and DB triggers). _Code + DB synced & unit-tested; remaining: live queue order and multi-branch retest._
- [ ] **2.2** Restore Average Waiting Time metric consistently across Queue and Floor Insight. _Live parity observed on b017afaa (`BossMich`: Floor Insight `22m` = Queue `22 min`, `1` visit) and unit-tested (`daylightQueuePresentation.test.js`); remaining: live write test with `0`, `1`, `3` cars and past-midnight wait._
- [ ] **2.3** Prevent vehicles from entering In Progress without an assigned crew. _DB trigger & RPC aligned (`20261130170000`); remaining: live write test (no crew, absent, clocked-in, cross-branch, multi-service)._
- [ ] **2.4** Ensure vehicles under In Progress have already started their service and do not still display `Start Service`. _Remaining: live start, reload, return, and restart test._
- [x] **2.5** Ensure `Final Checking` is available at the appropriate stage, instead of only showing `Stop Service`. _Verified: 48aec926, 30 Nov, Bacoor Team Lead; f61ef77f, 1 Dec, Bacoor Operations Lead and Assistant Super Admin._
- [ ] **2.6** Provide an option to modify or change the assigned service. _Per-line Modify (`090762d3`) and finished lock (`b017afaa`) live, plus local stale-promo fix (`activeBookingPromoDiscountMinor`); remaining: live Modify + reload check across Queue & POS for 1- and 2-service visits._
- [ ] **2.7** Ensure queue status and available actions are consistent throughout the workflow. _Trigger + app alignment unit-tested (`queuePosRoleRules.test.js`, `finishedTicketLock.test.js`); remaining: live allowed/refused transition tests per role._

## 3. Quality Assurance & Redo
- [x] **3.1** Use `Mark Redo` instead of `Failed QA` as the action button. _Verified: dafb4745, 30 Nov, Super Admin and both Team Leads; 48aec926, Bacoor Team Lead._
- [x] **3.2** Ensure vehicles marked for redo automatically appear in the `Failed QA` section. _Verified: 48aec926, 30 Nov, Bacoor Team Lead: in Failed QA right away and after a reload._
- [x] **3.3** Fix missing vehicles in the `Failed QA` section. _Verified: dafb4745, 30 Nov, Super Admin and both Team Leads, tickets checked that day._
- [x] **3.4** Ensure vehicles undergoing redo can return to `Final Checking` after corrections are completed. _Verified: 48aec926, 30 Nov, Bacoor Team Lead: back in Final Checking after a reload._

## 4. POS & Payment
- [ ] **4.1** Fix RBAC permissions for Modify, Return to Queue and payment. _Rules aligned (`090762d3`, `17253716`, `b017afaa`), live `opslead` POS read-only confirmed no `Charge`; remaining: live write save/refusal tests per role._
- [ ] **4.2** Fix POS multi-line visits, so checkout never hides or combines services. _Guards in `validateVisitHandoffIntegrity`, `assert_pos_sale_integrity` (`20261130170000`), and `20261201110000`; remaining: live retest of missing-service, ₱0 after Modify, and reload mismatch._
- [ ] **4.3** Display a complete itemized breakdown of total amount, services, products, quantities, and discounts. _Deployed on `8dc2d66c` (`src/lib/posSale.js` & `src/pages/PosPage.jsx`: `summarizePosBreakdown` / `displayPosLineListMinor` so `Subtotal - Discounts - Membership - Promo voucher = Total Due`, `14/14` live revision QA passed); remaining: interactive live multi-item checkout verification._
- [x] **4.4** Provide Return to Queue. _Verified: f61ef77f, 1 Dec, Bacoor: Branch Admin returned it twice, Team Lead corrected it; live refused return and resend once paid (17253716)._
- [x] **4.5** Ensure corrected job orders can return to POS without creating duplicate transactions or charges. _Verified: f61ef77f, 1 Dec, Bacoor: two returns, corrections and resends by Branch Admin and Team Lead, one sale for the correct total._
- [x] **4.6** Synchronize `For Payment` records between Carwash Queue and POS. _Verified: 48aec926 and f61ef77f, 30 Nov - 1 Dec: Queue matched POS for Super Admin, Assistant Super Admin, Operations Lead (all branches), Branch Admin (Bacoor and Batangas) and Investor (Bacoor)._

## 5. Notes & Feedback
- [ ] **5.1** Retain only a simple Notes feature. _Code & RLS hardened (`20261130170000`, `20261201100000`); remaining: live note save, reload, and role/branch visibility test._
- [ ] **5.2** Remove `Like`, `Dislike`, `General`, and other unnecessary feedback categories. _Fix landed in `090762d3` (`customerHistory.js` renders `Guest note` with `null` category/amount, unit-tested in `visibleFixes.test.js`); remaining: live check of a saved note inside History UI._

## 6. Detailing
- [ ] **6.1** Investigate and fix duplicate coating entries and Detailing bookings. _Verified on live DB (`b017afaa`): `34` active services, `0` duplicate active service names, `NKA9234` holds `3` historical `2026-09-23` test rows; duplicate Detailing guard applied in `20261130170000`; remaining: live double-save booking test._
- [ ] **6.2** Verify Polish pricing (₱2,500 / ₱3,000 / ₱3,500 / ₱4,500) and category (`General`, Carwash Queue only). _Decision locked and live on `8dc2d66c`: `Polish` (`general`, `₱2,500` base), `1 Step Detailing`, and `3 Steps Detailing` are scoped strictly to Carwash Queue (`src/lib/serviceKinds.js` + `src/lib/queueFamilies.js`); remaining: interactive live Board vs Floor Insight sign-off._

## 7. Final Verification & System Polish
- [ ] **7.1** Review every file affected by the checklist & QA audit fixes. _Reviewed, unit-tested, and deployed through `8dc2d66c` + `20261202100000_handoff_fixes.sql`._
- [ ] **7.2** Verify all buttons, forms, API calls and database actions end to end. _Read-only `127/127` (`55169407`) + `39/39` targeted (`8dc2d66c`, `0` backend 4xx) + `14/14` live revision QA + rolled-back SQL verification pass live; remaining: interactive live write walkthroughs across roles._
- [ ] **7.3** Test role and branch permissions. _Unit RBAC (`2949/2949`) + rolled-back SQL role tests + `0` 4xx role walk verified on `8dc2d66c`; remaining: live write checks across `Sales`, `Marketing`, `Investor`, `Robert`, `Crew 1–3`._
- [ ] **7.4** Verify data synchronization across modules (`For Payment`, multi-line visit totals, waiting time today window). _SQL handoff/override isolation + Queue/Floor Insight/Detailing 1:1 parity + `14/14` live revision QA verified; remaining: full multi-screen live write walkthrough._
- [ ] **7.5** Ensure existing working functionality is not broken. _Triggers + UI aligned on `8dc2d66c` + `20261202100000`; remaining: interactive live write regression pass on Queue, POS, redo, Notes, Detailing._
- [ ] **7.6** Run lint, unit, browser, database and build checks. There is no TypeScript check: this is a JavaScript project. _`20261202100000_handoff_fixes.sql` applied & rolled-back SQL verification passed live; `8dc2d66c` live on Vercel (`0` runtime errors) with `lint`, `audit:api-auth`, `check`, `test` (`2949/2949`), `build`, `test:browser` (`41/41`), `e2e-sidebar-820`, `e2e-revision-qa` (`14/14`), and `e2e-nav-walk` (`39/39` targeted, `0` backend 4xx) all green._
- [ ] **7.7** Do not mark any checklist item completed before it is verified. _Enforced: remaining interactive write items stay unticked until live write walkthroughs complete._
- [ ] **7.8** Document unresolved issues clearly. _Updated on 2 Dec 2026 alongside `HANDOFF.md` (`8dc2d66c` + `20261202100000_handoff_fixes.sql` live, no secrets or private test data committed)._
