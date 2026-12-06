# RBAC & Architecture Review

> 219 nodes · cohesion 0.04

## Key Concepts

- **permissions.js** (332 connections) — `src/auth/permissions.js`
- **isSuperAdmin()** (126 connections) — `src/auth/permissions.js`
- **allowRoute()** (109 connections) — `src/auth/permissions.js`
- **getOperationsNav()** (87 connections) — `src/auth/permissions.js`
- **masterTestPlanVerification.test.js** (75 connections) — `tests/masterTestPlanVerification.test.js`
- **isAssistantSuperAdmin()** (69 connections) — `src/auth/permissions.js`
- **smartSearchCatalog.js** (61 connections) — `src/lib/smartSearchCatalog.js`
- **smartSearchApi.mjs** (55 connections) — `server/smartSearchApi.mjs`
- **canAccessPos()** (49 connections) — `src/auth/permissions.js`
- **hasGrant()** (47 connections) — `src/auth/permissions.js`
- **salesRole.test.js** (43 connections) — `tests/salesRole.test.js`
- **authzMoneyGates.test.js** (35 connections) — `tests/authzMoneyGates.test.js`
- **audit-rbac-crud.mjs** (33 connections) — `scripts/audit-rbac-crud.mjs`
- **canEditQueueOperations()** (33 connections) — `src/auth/permissions.js`
- **canManageServices()** (33 connections) — `src/auth/permissions.js`
- **rbacMatrix.test.js** (32 connections) — `tests/rbacMatrix.test.js`
- **teamLeadScope.test.js** (32 connections) — `tests/teamLeadScope.test.js`
- **canAccessCrm()** (30 connections) — `src/auth/permissions.js`
- **canEditFinanceBooks()** (29 connections) — `src/auth/permissions.js`
- **isOperationsLead()** (26 connections) — `src/auth/permissions.js`
- **redirectForRole()** (26 connections) — `src/auth/permissions.js`
- **adminScope.test.js** (26 connections) — `tests/adminScope.test.js`
- **isBranchAdmin()** (25 connections) — `src/auth/permissions.js`
- **operationsLead.test.js** (25 connections) — `tests/operationsLead.test.js`
- **resolveSearchScope()** (24 connections) — `server/smartSearchApi.mjs`
- *... and 194 more nodes in this community*

## Relationships

- [CRM Notes & Ops Chrome](CRM_Notes_&_Ops_Chrome.md) (91 shared connections)
- [Daylight Shells & Daily Sheet](Daylight_Shells_&_Daily_Sheet.md) (85 shared connections)
- [E2E Cutover Verification](E2E_Cutover_Verification.md) (81 shared connections)
- [QA & Verification Scripts](QA_&_Verification_Scripts.md) (78 shared connections)
- [Branch Scope & Notifications](Branch_Scope_&_Notifications.md) (67 shared connections)
- [Auth Provider & Session Context](Auth_Provider_&_Session_Context.md) (66 shared connections)
- [authRedirect.js](authRedirect.js.md) (61 shared connections)
- [BookingBoardPage](BookingBoardPage.md) (45 shared connections)
- [Ops Pickers & Form Results](Ops_Pickers_&_Form_Results.md) (37 shared connections)
- [Branch & Vehicle Admin APIs](Branch_&_Vehicle_Admin_APIs.md) (31 shared connections)
- [visibleFixes.test.js](visibleFixes.test.js.md) (28 shared connections)
- [Vercel API Gateways](Vercel_API_Gateways.md) (24 shared connections)

## Source Files

- `ARCHITECTURAL_ANALYSIS_REPORT.md`
- `docs/architecture-review.md`
- `docs/plans/2026-10-29-shop-day-readiness.md`
- `docs/plans/2026-11-15-full-system-uat-and-cleanup.md`
- `scripts/_gen-role-matrix.mjs`
- `scripts/audit-rbac-crud.mjs`
- `scripts/e2e-pos-part2.mjs`
- `server/pointsShop.mjs`
- `server/provisionCustomer.mjs`
- `server/smartSearchApi.mjs`
- `src/App.jsx`
- `src/auth/AuthProvider.jsx`
- `src/auth/permissions.js`
- `src/lib/smartSearchCatalog.js`
- `src/pages/AttendancePage.jsx`
- `src/pages/EmployeesHubPage.jsx`
- `src/pages/MyCashAdvancesPage.jsx`
- `src/pages/NotificationsPage.jsx`
- `src/pages/ReportsPage.jsx`
- `src/pages/RewardsPage.jsx`

## Audit Trail

- EXTRACTED: 2007 (95%)
- INFERRED: 114 (5%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*