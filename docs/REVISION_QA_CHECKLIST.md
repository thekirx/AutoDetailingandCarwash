# Hakum Auto Care — Revision & QA Checklist

> Status on 30 Nov 2026. Tick an item only after it passes on the live app and database.
> Most fixes for the open items are in `20261130170000_queue_pos_role_rules.sql` and the matching
> app changes. They still need live tests. An unticked item is unproven, not always broken.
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
- [ ] **2.5** Ensure `Final Checking` is available at the appropriate stage, instead of only showing `Stop Service`.
- [ ] **2.6** Provide an option to modify or change the assigned service.
- [ ] **2.7** Ensure queue status and available actions are consistent throughout the workflow.

## 3. Quality Assurance & Redo
- [x] **3.1** Use `Mark Redo` instead of `Failed QA` as the action button.
- [ ] **3.2** Ensure vehicles marked for redo automatically appear in the `Failed QA` section.
- [x] **3.3** Fix missing vehicles in the `Failed QA` section.
- [ ] **3.4** Ensure vehicles undergoing redo can return to `Final Checking` after corrections are completed.

## 4. POS & Payment
- [ ] **4.1** Fix RBAC permissions for Modify, Return to Queue and payment.
- [ ] **4.2** Fix POS multi-line visits, so checkout never hides or combines services.
- [ ] **4.3** Display a complete itemized breakdown of total amount, services, products, quantities, and discounts.
- [ ] **4.4** Provide Return to Queue.
- [ ] **4.5** Ensure corrected job orders can return to POS without creating duplicate transactions or charges.
- [ ] **4.6** Synchronize `For Payment` records between Carwash Queue and POS.

## 5. Notes & Feedback
- [ ] **5.1** Retain only a simple Notes feature.
- [x] **5.2** Remove `Like`, `Dislike`, `General`, and other unnecessary feedback categories.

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
