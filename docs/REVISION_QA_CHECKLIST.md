# Hakum Auto Care — Revision & QA Checklist

> Status on 1 Dec 2026: **8 of 33 ticked.** Tick an item only after it passes on the live app and database.
> Live: 17253716, with `20261201100000`, `20261201110000` and `20261201101000`.
> From now on, every new `bookings` column needs its own `SELECT` grant (see `20261201101000`).
> Being live doesn't complete an item. An unticked item still needs a fix, a test or an answer.
> Waiting on others: the final menu design (1.1, 1.4) and the client's Polish price and category (6.2).

## 1. Navigation & UI Cleanup
- [ ] **1.1** Retain only the 6 primary modules (`Floor Insight`, `Carwash Queue`, `Detailing`, `Team P`, `POS`, `Financials`) at top level, with secondary role-allowed pages tucked inside a collapsible `More` group (`OperationsLayout.jsx`).
- [ ] **1.2** Clean up collapsed 820px rail clipping and double brand logo marks (`src/styles.css`).
- [ ] **1.3** Remove non-functional buttons and dead links.
- [ ] **1.4** Simplify the overall interface while keeping every role's allowed tabs accessible inside `More`.

## 2. Carwash Queue & Service Workflow
- [ ] **2.1** Retain existing queue system; document exact crew-exempt categories (`CREW_EXEMPT_PAY_CATEGORIES = ['ppf', 'detailing']` shared between `queueLogic.js` and DB triggers).
- [ ] **2.2** Restore Average Waiting Time metric consistently across Queue and Floor Insight.
- [ ] **2.3** Prevent vehicles from entering In Progress without an assigned crew.
- [ ] **2.4** Ensure vehicles under In Progress have already started their service and do not still display `Start Service`.
- [x] **2.5** Ensure `Final Checking` is available at the appropriate stage, instead of only showing `Stop Service`. _Verified: 48aec926, 30 Nov, Bacoor Team Lead; f61ef77f, 1 Dec, Bacoor Operations Lead and Assistant Super Admin._
- [ ] **2.6** Provide an option to modify or change the assigned service.
- [ ] **2.7** Ensure queue status and available actions are consistent throughout the workflow.

## 3. Quality Assurance & Redo
- [x] **3.1** Use `Mark Redo` instead of `Failed QA` as the action button. _Verified: dafb4745, 30 Nov, Super Admin and both Team Leads; 48aec926, Bacoor Team Lead._
- [x] **3.2** Ensure vehicles marked for redo automatically appear in the `Failed QA` section. _Verified: 48aec926, 30 Nov, Bacoor Team Lead: in Failed QA right away and after a reload._
- [x] **3.3** Fix missing vehicles in the `Failed QA` section. _Verified: dafb4745, 30 Nov, Super Admin and both Team Leads, tickets checked that day._
- [x] **3.4** Ensure vehicles undergoing redo can return to `Final Checking` after corrections are completed. _Verified: 48aec926, 30 Nov, Bacoor Team Lead: back in Final Checking after a reload._

## 4. POS & Payment
- [ ] **4.1** Fix RBAC permissions for Modify, Return to Queue and payment.
- [ ] **4.2** Fix POS multi-line visits, so checkout never hides or combines services.
- [ ] **4.3** Display a complete itemized breakdown of total amount, services, products, quantities, and discounts.
- [x] **4.4** Provide Return to Queue. _Verified: f61ef77f, 1 Dec, Bacoor: Branch Admin returned it twice, Team Lead corrected it; live refused return and resend once paid (17253716)._
- [x] **4.5** Ensure corrected job orders can return to POS without creating duplicate transactions or charges. _Verified: f61ef77f, 1 Dec, Bacoor: two returns, corrections and resends by Branch Admin and Team Lead, one sale for the correct total._
- [x] **4.6** Synchronize `For Payment` records between Carwash Queue and POS. _Verified: 48aec926 and f61ef77f, 30 Nov - 1 Dec: Queue matched POS for Super Admin, Assistant Super Admin, Operations Lead (all branches), Branch Admin (Bacoor and Batangas) and Investor (Bacoor)._

## 5. Notes & Feedback
- [ ] **5.1** Retain only a simple Notes feature.
- [ ] **5.2** Remove `Like`, `Dislike`, `General`, and other unnecessary feedback categories. Still shown in History, so it was unticked on 1 Dec.

## 6. Detailing
- [ ] **6.1** Investigate and fix duplicate coating entries and Detailing bookings.
- [ ] **6.2** Verify Polish pricing (₱2,500 / ₱3,000 / ₱3,500 / ₱4,500) and category with the client. **Waiting for the client.**

## 7. Final Verification & System Polish
- [ ] **7.1** Review every file affected by the checklist & QA audit fixes.
- [ ] **7.2** Verify all buttons, forms, API calls and database actions end to end.
- [ ] **7.3** Test role and branch permissions.
- [ ] **7.4** Verify data synchronization across modules (`For Payment`, multi-line visit totals, waiting time today window).
- [ ] **7.5** Ensure existing working functionality is not broken.
- [ ] **7.6** Run lint, unit, browser, database and build checks. There is no TypeScript check: this is a JavaScript project.
- [ ] **7.7** Do not mark any item completed before it is verified.
- [ ] **7.8** Document unresolved issues clearly.
