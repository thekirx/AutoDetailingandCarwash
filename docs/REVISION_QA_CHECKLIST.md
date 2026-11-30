# Hakum Auto Care — Revision & QA Checklist

> Re-audited against [`QA_AUDIT_REASSESSMENT.md`](file:///c:/Users/jcuad/OneDrive/Documents/AutoDetailingandCarwash/docs/QA_AUDIT_REASSESSMENT.md). Only mark items `[x]` after both code and database/staging verification complete.

## 1. Navigation & UI Cleanup
- [x] Retain only the 6 primary modules (`Floor Insight`, `Carwash Queue`, `Detailing`, `Team P`, `POS`, `Financials`) at top level, with secondary role-allowed pages tucked inside a collapsible `More` group (`OperationsLayout.jsx`).
- [x] Clean up collapsed 820px rail clipping and double brand logo marks (`src/styles.css`).
- [x] Remove non-functional buttons and dead links (`getDetailerMore` Payslips removed; `uiDeadControls` & `sidebarAllRolesCompleteness` pass).
- [x] Simplify the overall interface while keeping every role's allowed tabs accessible inside `More`.

## 2. Carwash Queue & Service Workflow
- [x] Retain existing queue system; document exact crew-exempt categories (`CREW_EXEMPT_PAY_CATEGORIES = ['ppf', 'detailing']` shared between `queueLogic.js` and DB triggers).
- [ ] Restore Average Waiting Time metric consistently across Queue and Floor Insight *(code updated to today-Manila window without 24h `"—"` cap; pending archiving 18 stale Bacoor rows in `20261129213500` and live UI verification)*.
- [ ] Prevent vehicles from entering In Progress without an assigned crew *(UI & direct trigger block it; `20261129213500` hardening for `SECURITY DEFINER` `admin_override_queue_status` ready to apply)*.
- [x] Ensure vehicles under In Progress have already started their service and do not still display `Start Service`.
- [x] Ensure `Final Checking` is available at the appropriate stage, instead of only showing `Stop Service`.
- [x] Provide an option to modify or change the assigned service (`QueueTicketEditor`, `PosPage` Modify + `syncPaymentHandoffIfNeeded` across service/price/size changes).
- [ ] Ensure queue status and available actions are consistent throughout the workflow *(awaiting `20261129213500` state-transition guard in `admin_override_queue_status`)*.

## 3. Quality Assurance & Redo
- [x] Use `Mark Redo` instead of `Failed QA` as the action button.
- [x] Ensure vehicles marked for redo automatically appear in the `Failed QA` section.
- [x] Fix missing vehicles in the `Failed QA` section.
- [x] Ensure vehicles undergoing redo can return to `Final Checking` after corrections are completed.

## 4. POS & Payment
- [ ] Fix RBAC permissions so authorized roles (`BossMich`, `ASA`, `Operations Lead`, `Branch Admin`, `Team Lead`) can Modify while Postgres RLS/trigger blocks Crew, Sales, Detailer, and Marketing *(UI updated; awaiting `20261129213500` RLS/trigger hardening)*.
- [x] Fix POS multi-line visit integrity (`validateVisitHandoffIntegrity` catches sibling query errors / line-sum mismatch and blocks checkout instead of charging collapsed lines).
- [x] Display a complete itemized breakdown of total amount, services, products, quantities, and discounts.
- [ ] Provide Return to Queue (`for_payment` -> `final_checking` via `adminOverrideTicketStatus`) *(code fixed to target `final_checking`; awaiting `20261129213500` DB hardening)*.
- [x] Ensure corrected job orders can return to POS without creating duplicate transactions or charges.
- [x] Synchronize `For Payment` records between Carwash Queue and POS.

## 5. Notes & Feedback
- [x] Retain only a simple Notes feature (`note_type = 'general'`).
- [x] Remove `Like`, `Dislike`, `General`, and other unnecessary feedback categories.

## 6. Detailing
- [x] Investigate and fix duplicate active coating issue (`ceramic-coating` archived; 0 duplicate active services). *(Note: Nov 27 migration updated historical completed coating rows; preserved for audit review.)*
- [x] Verify `Polish` pricing (`₱2,500 / ₱3,000 / ₱3,500 / ₱4,500` Small→XL) and category (`pay_category = 'general'`) per owner sign-off.

## 7. Final Verification & System Polish
- [x] Review every file affected by the checklist & QA audit fixes.
- [ ] Verify all buttons, forms, API calls, and hardened DB policies/triggers end-to-end after applying `20261129213500`.
- [ ] Test revised RBAC & override refusals after `20261129213500` lands.
- [x] Verify data synchronization across modules (`For Payment`, multi-line visit totals, waiting time today window).
- [ ] Ensure existing working functionality is not broken after DB migration lands.
- [x] Perform lint, API auth audit, regression checks, production build, and unit tests.
- [x] Do not mark any checklist item completed ahead of verification (`QA_AUDIT_REASSESSMENT.md`).
- [x] Document unresolved issues, DB migration consent gate, and sandbox/key rotation notes clearly.
