# Hakum Auto Care — Revision & QA Checklist

> Status on 2 Dec 2026: **8 of 33 ticked.** Tick an item only after it passes on the live app and database.
> Live DB: migrations applied through `20261202100000` (`handoff_fixes`). Pending Vercel app deploy: Dec 2 code fixes (POS itemized promo breakdown, mocked `pushAuth` test seam, General-only `Polish`/`1-Step`/`3-Steps`, History status-only links, Crew Floor removal, Ops Lead `Assign to branch` & `Employees` directory, `Restricted` contact label, Final Checking detailing outcome capture, finished car-size reason requirement, mobile sidebar portal Daylight fix).
> From now on, every new `bookings` column needs its own `SELECT` grant (see `20261201101000`).
> Being live doesn't complete an item. An unticked item still needs a fix, a test or an answer.
> Waiting on others: final menu layout across roles (`1.1`, `1.4`); locked product/service decisions (`Polish` in `General` at `₱2,500–₱4,500`, `Crew Floor` removed, `Ops Lead` branch assignment, Detailing outcome at `Final Checking`) are implemented locally awaiting push & live DB verification.

## 1. Navigation & UI Cleanup
- [ ] **1.1** Retain only the 6 primary modules (`Floor Insight`, `Carwash Queue`, `Detailing`, `Team P`, `POS`, `Financials`) at top level, with secondary role-allowed pages tucked inside a collapsible `More` group (`OperationsLayout.jsx`). _Partially verified on b017afaa (`820 px` & `1,280 px` clean for `BossMich`, `ASA`, `Branch Admin`, `0` overflow); waiting on final menu design across roles._
- [ ] **1.2** Clean up collapsed 820px rail clipping and double brand logo marks (`src/styles.css`). _Navigation walk on b017afaa passed `127/127` routes/tabs with `0` backend 4xx; remaining: confirm secondary pages under `More` against final menu design._
- [ ] **1.3** Remove non-functional buttons and dead links. _Partially verified on b017afaa: Operations Lead POS hides `Charge`, `Sales`/`Investor` Queue is view-only with `0` openable cards, `Branch Admin` Detailing shows `View` on finished jobs; remaining: action-by-action live write check across `TL`, `Detailer`, `Crew`, `Marketing`, `Video`, `ASA`._
- [ ] **1.4** Simplify the overall interface while keeping every role's allowed tabs accessible inside `More`. _Screen-reader labels verified on `b017afaa` (`0` missing labels at `820 px` & `1,280 px`); waiting on final menu design._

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
- [ ] **4.3** Display a complete itemized breakdown of total amount, services, products, quantities, and discounts. _Local TDD fix applied in `src/lib/posSale.js` & `src/pages/PosPage.jsx` (`summarizePosBreakdown` / `displayPosLineListMinor`) so `Subtotal - Discounts - Membership - Promo voucher = Total Due`; remaining: deploy and verify live checkout (2 services + 2 products qty 3 + voucher + discount) vs saved `sales` row._
- [x] **4.4** Provide Return to Queue. _Verified: f61ef77f, 1 Dec, Bacoor: Branch Admin returned it twice, Team Lead corrected it; live refused return and resend once paid (17253716)._
- [x] **4.5** Ensure corrected job orders can return to POS without creating duplicate transactions or charges. _Verified: f61ef77f, 1 Dec, Bacoor: two returns, corrections and resends by Branch Admin and Team Lead, one sale for the correct total._
- [x] **4.6** Synchronize `For Payment` records between Carwash Queue and POS. _Verified: 48aec926 and f61ef77f, 30 Nov - 1 Dec: Queue matched POS for Super Admin, Assistant Super Admin, Operations Lead (all branches), Branch Admin (Bacoor and Batangas) and Investor (Bacoor)._

## 5. Notes & Feedback
- [ ] **5.1** Retain only a simple Notes feature. _Code & RLS hardened (`20261130170000`, `20261201100000`); remaining: live note save, reload, and role/branch visibility test._
- [ ] **5.2** Remove `Like`, `Dislike`, `General`, and other unnecessary feedback categories. _Fix landed in `090762d3` (`customerHistory.js` renders `Guest note` with `null` category/amount, unit-tested in `visibleFixes.test.js`); remaining: live check of a saved note inside History UI._

## 6. Detailing
- [ ] **6.1** Investigate and fix duplicate coating entries and Detailing bookings. _Verified on live DB (`b017afaa`): `34` active services, `0` duplicate active service names, `NKA9234` holds `3` historical `2026-09-23` test rows; duplicate Detailing guard applied in `20261130170000`; remaining: live double-save booking test._
- [ ] **6.2** Verify Polish pricing (₱2,500 / ₱3,000 / ₱3,500 / ₱4,500) and category (`General`, Carwash Queue only). _Decision locked: kept `Polish`, `1 Step Detailing`, and `3 Steps Detailing` in `General` (`src/lib/serviceKinds.js` + `src/lib/queueFamilies.js`) with `₱2,500 / ₱3,000 / ₱3,500 / ₱4,500`; remaining: deploy and confirm live Detailing Board vs Floor Insight 1:1 parity._

## 7. Final Verification & System Polish
- [ ] **7.1** Review every file affected by the checklist & QA audit fixes. _Reviewed through `b017afaa` + local POS breakdown diff; re-verify after local fix is deployed._
- [ ] **7.2** Verify all buttons, forms, API calls and database actions end to end. _Read-only UI + `127/127` nav walk & `14/14` live QA checks pass on `b017afaa`; remaining: live allowed/refused write mutations after deploy._
- [ ] **7.3** Test role and branch permissions. _Remaining: live write checks across all roles including `Sales`, `Marketing`, `Investor`, `Robert`, `Crew 1–3`, and branch scoping._
- [ ] **7.4** Verify data synchronization across modules (`For Payment`, multi-line visit totals, waiting time today window). _Unit-tested & Queue/Floor Insight avg wait + POS/Queue `For Payment` verified; remaining: full multi-screen live comparison after deploy._
- [ ] **7.5** Ensure existing working functionality is not broken. _Triggers + UI aligned through `b017afaa`; remaining: live regression pass on Queue, POS, redo, Notes, Detailing after final deploy._
- [ ] **7.6** Run lint, unit, browser, database and build checks. There is no TypeScript check: this is a JavaScript project. _`20261202100000_handoff_fixes.sql` applied & rolled-back SQL verification passed live; local `lint`, `audit:api-auth`, `check`, `test`, `build`, and `test:browser` re-run on final working tree._
- [ ] **7.7** Do not mark any checklist item completed before it is verified. _Enforced: remaining workflow items stay unticked until full post-deploy E2E write verification passes._
- [ ] **7.8** Document unresolved issues clearly. _Updated on 2 Dec 2026 alongside `HANDOFF.md` (`20261202100000_handoff_fixes.sql` applied live, app changes prepared for deploy, no secrets or private test data committed)._
