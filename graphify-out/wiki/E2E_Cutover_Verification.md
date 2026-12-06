# E2E Cutover Verification

> 96 nodes · cohesion 0.03

## Key Concepts

- **ROLES** (101 connections) — `src/auth/permissions.js`
- **e2e-rbac-matrix.mjs** (36 connections) — `scripts/e2e-rbac-matrix.mjs`
- **e2e-ops-cutover.mjs** (34 connections) — `scripts/e2e-ops-cutover.mjs`
- **demoPassword()** (29 connections) — `src/lib/demoAccounts.js`
- **financeCorporate.js** (24 connections) — `src/lib/financeCorporate.js`
- **e2e-readiness.mjs** (22 connections) — `scripts/e2e-readiness.mjs`
- **ownerRevisionsPhase5.test.js** (22 connections) — `tests/ownerRevisionsPhase5.test.js`
- **investorBoundaryFreshness.test.js** (18 connections) — `tests/investorBoundaryFreshness.test.js`
- **payrollSeam.test.js** (18 connections) — `tests/payrollSeam.test.js`
- **e2e-rbac-part1.mjs** (15 connections) — `scripts/e2e-rbac-part1.mjs`
- **salesAllBranchesNotifications.test.js** (15 connections) — `tests/salesAllBranchesNotifications.test.js`
- **e2e-part5-finance.mjs** (13 connections) — `scripts/e2e-part5-finance.mjs`
- **docCutover.test.js** (13 connections) — `tests/docCutover.test.js`
- **overnightAuditRegressions.test.js** (12 connections) — `tests/overnightAuditRegressions.test.js`
- **probe-live-security-state.mjs** (11 connections) — `scripts/probe-live-security-state.mjs`
- **probe-sheet-read-scope.mjs** (10 connections) — `scripts/probe-sheet-read-scope.mjs`
- **canAccessCorporateFinance()** (8 connections) — `src/lib/financeCorporate.js`
- **canManageFinanceVendors()** (7 connections) — `src/lib/financeCorporate.js`
- **filterFinanceBranchOptions()** (5 connections) — `src/lib/financeCorporate.js`
- **isCorporateBranch()** (5 connections) — `src/lib/financeCorporate.js`
- **CORPORATE_BRANCH_SLUG** (4 connections) — `src/lib/financeCorporate.js`
- **labelFinanceBranch()** (4 connections) — `src/lib/financeCorporate.js`
- **rollupCorporatePeriod()** (4 connections) — `src/lib/financeCorporate.js`
- **code()** (4 connections) — `tests/investorBoundaryFreshness.test.js`
- **INVESTOR_ROUTE_KEYS** (3 connections) — `src/auth/permissions.js`
- *... and 71 more nodes in this community*

## Relationships

- [RBAC & Architecture Review](RBAC_&_Architecture_Review.md) (81 shared connections)
- [QA & Verification Scripts](QA_&_Verification_Scripts.md) (44 shared connections)
- [demoAccounts.js](demoAccounts.js.md) (11 shared connections)
- [CRM Notes & Ops Chrome](CRM_Notes_&_Ops_Chrome.md) (10 shared connections)
- [@supabase/supabase-js](@supabase-supabase-js.md) (8 shared connections)
- [formatMoney](formatMoney.md) (8 shared connections)
- [requestBriefE2e.test.js](requestBriefE2e.test.js.md) (7 shared connections)
- [authRedirect.js](authRedirect.js.md) (6 shared connections)
- [Branch Scope & Notifications](Branch_Scope_&_Notifications.md) (5 shared connections)
- [Daylight Shells & Daily Sheet](Daylight_Shells_&_Daily_Sheet.md) (5 shared connections)
- [payroll.js](payroll.js.md) (5 shared connections)
- [Web Push & Crypto Utils](Web_Push_&_Crypto_Utils.md) (4 shared connections)

## Source Files

- `AUDIT_CHECKLIST.md`
- `E2E_CHECKLIST.md`
- `scripts/e2e-ops-cutover.mjs`
- `scripts/e2e-part5-finance.mjs`
- `scripts/e2e-rbac-matrix.mjs`
- `scripts/e2e-rbac-part1.mjs`
- `scripts/e2e-readiness.mjs`
- `scripts/probe-live-security-state.mjs`
- `scripts/probe-sheet-read-scope.mjs`
- `src/auth/permissions.js`
- `src/components/merch/PickupHandover.jsx`
- `src/lib/demoAccounts.js`
- `src/lib/financeCorporate.js`
- `src/lib/payroll.js`
- `tests/docCutover.test.js`
- `tests/investorBoundaryFreshness.test.js`
- `tests/overnightAuditRegressions.test.js`
- `tests/ownerRevisionsPhase5.test.js`
- `tests/payrollSeam.test.js`
- `tests/salesAllBranchesNotifications.test.js`

## Audit Trail

- EXTRACTED: 392 (99%)
- INFERRED: 3 (1%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*