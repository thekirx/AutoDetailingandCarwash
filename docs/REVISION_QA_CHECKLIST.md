# Hakum Auto Care — Revision & QA Checklist

> Re-audited against [`QA_AUDIT_REASSESSMENT.md`](file:///c:/Users/jcuad/OneDrive/Documents/AutoDetailingandCarwash/docs/QA_AUDIT_REASSESSMENT.md). Only mark items `[x]` after both code and database/staging verification complete.

## 1. Navigation & UI Cleanup
- [x] Retain only the 6 primary modules (`Floor Insight`, `Carwash Queue`, `Detailing`, `Team P`, `POS`, `Financials`) at top level, with secondary role-allowed pages tucked inside a collapsible `More` group (`OperationsLayout.jsx`).
- [x] Clean up collapsed 820px rail clipping and double brand logo marks (`src/styles.css`).
- [x] Remove non-functional buttons and dead links (`getDetailerMore` Payslips removed; `uiDeadControls` & `sidebarAllRolesCompleteness` pass).
- [x] Simplify the overall interface while keeping every role's allowed tabs accessible inside `More`.

## 2. Carwash Queue & Service Workflow
- [x] Retain existing queue system; document exact crew-exempt categories (`CREW_EXEMPT_PAY_CATEGORIES = ['ppf', 'detailing']` shared between `queueLogic.js` and DB triggers).
- [x] Restore Average Waiting Time metric consistently across Queue and Floor Insight *(today-Manila window without 24h `"—"` cap; 18 stale pre-Nov 20 Bacoor rows archived in `20261129213500`; verified live in `e2e-revision-qa` 14/14 and `daylightQueuePresentation.test.js`)*.
- [x] Prevent vehicles from entering In Progress without an assigned crew *(enforced in UI, queue trigger, and `SECURITY DEFINER` `admin_override_queue_status` via `20261129213500`; verified live in `e2e-live-mutations` 19/19)*.
- [x] Ensure vehicles under In Progress have already started their service and do not still display `Start Service`.
- [x] Ensure `Final Checking` is available at the appropriate stage, instead of only showing `Stop Service`.
- [x] Provide an option to modify or change the assigned service (`QueueTicketEditor`, `PosPage` Modify + `syncPaymentHandoffIfNeeded` across service/price/size changes; fixed stale `base_price_minor` check in `20261130094700` & `queueApi.js`).
- [x] Ensure queue status and available actions are consistent throughout the workflow *(enforced state-transition guard in `admin_override_queue_status` via `20261129213500`; verified live via `verify-db-refusals` 6/6 and `e2e-live-mutations` 19/19)*.

## 3. Quality Assurance & Redo
- [x] Use `Mark Redo` instead of `Failed QA` as the action button.
- [x] Ensure vehicles marked for redo automatically appear in the `Failed QA` section.
- [x] Fix missing vehicles in the `Failed QA` section.
- [x] Ensure vehicles undergoing redo can return to `Final Checking` after corrections are completed.

## 4. POS & Payment
- [x] Fix RBAC permissions so authorized roles (`BossMich`, `ASA`, `Operations Lead`, `Branch Admin`, `Team Lead`) can Modify while Postgres RLS/trigger blocks Crew, Sales, Detailer, and Marketing *(enforced via `20261129213500` + `20261130094700`; verified live in `verify-db-refusals` 6/6)*.
- [x] Fix POS multi-line visit integrity (`validateVisitHandoffIntegrity` catches sibling query errors / line-sum mismatch and blocks checkout instead of charging collapsed lines).
- [x] Display a complete itemized breakdown of total amount, services, products, quantities, and discounts.
- [x] Provide Return to Queue (`for_payment` -> `final_checking` via `adminOverrideTicketStatus`; hardened in `20261129213500` and verified live in `e2e-live-mutations` 19/19).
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
- [x] Verify all buttons, forms, API calls, and hardened DB policies/triggers end-to-end on live production (`64214a7b`, `20261129213500` + `20261130094700` applied & repaired on `lybxhpzzqqyqswvuwpxv`): `e2e-revision-qa` 14/14, `e2e-live-mutations` 19/19, `e2e-nav-walk` 127/127 (0 backend 4xx), `e2e-main-domain-and-system-verify` 12/12, sidebar 820px+1280px check, location/GPS E2E on both `https://hakumauto.vercel.app` and `https://www.hakumautocare.com`, and 0 Vercel runtime errors.
- [x] Test revised RBAC & override refusals live after `20261129213500` + `20261130094700` landed (`verify-db-refusals` 6/6: RLS rejects Crew/Sales/Marketing, trigger rejects Detailer, completed/for_payment override jumps rejected).
- [x] Verify data synchronization across modules (`For Payment`, multi-line visit totals, waiting time today window).
- [x] Ensure existing working functionality is not broken after DB migrations landed.
- [x] Perform ESLint (`npm run lint`), API auth audit (`44` handlers scanned, `0` failures), regression checks (`npm run check`), production build (`vite build`, 60 static routes), and unit tests (`2861/2861` pass). *(Note: this repository is JavaScript/JSX with ESLint rather than TypeScript `tsc`.)*
- [x] Do not mark any checklist item completed ahead of verification (`QA_AUDIT_REASSESSMENT.md`).
- [x] Document unresolved operational notes transparently: (1) JavaScript/JSX project uses ESLint rather than TypeScript `tsc`; (2) Nov 27 historical completed coating rows note retained for audit trail; (3) `DEMO_LOGIN_KEY` rotation remains an owner-coordinated security follow-up (requires updating Vercel `DEMO_LOGIN_KEY_SHA256` and local `.env` together).
