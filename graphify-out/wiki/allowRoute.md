# allowRoute()

> God node · 109 connections · `src/auth/permissions.js`

**Community:** [RBAC & Architecture Review](RBAC_&_Architecture_Review.md)

## Connections by Relation

### calls
- ScopedFloorDashboard() `EXTRACTED`
- isBranchAdmin() `EXTRACTED`
- resolvePostLoginPath() `EXTRACTED`
- runScopedQueries() `EXTRACTED`
- EmployeesHubPage() `EXTRACTED`
- isInvestor() `EXTRACTED`
- buildEmployeesNavChildren() `EXTRACTED`
- buildSmartSearchDestinations() `EXTRACTED`
- rows `EXTRACTED`
- buildQuickJumpDestinations() `EXTRACTED`
- EmployeesHubRedirect() `EXTRACTED`
- allowedRoleHome() `EXTRACTED`
- OpsRoleGate() `EXTRACTED`
- pickNotifyUrl() `EXTRACTED`
- bookingRoute() `EXTRACTED`
- CatalogCarsRedirect() `EXTRACTED`
- FinanceHubRedirect() `EXTRACTED`
- SystemHubRedirect() `EXTRACTED`
- allowedKeys() `EXTRACTED`

### contains
- permissions.js `EXTRACTED`

### imports
- App.jsx `EXTRACTED`
- OperationsPages.jsx `EXTRACTED`
- smartSearchCatalog.js `EXTRACTED`
- smartSearchApi.mjs `EXTRACTED`
- requestBriefE2e.test.js `EXTRACTED`
- e2e-role-qa-wave.mjs `EXTRACTED`
- salesRole.test.js `EXTRACTED`
- EmployeesHubPage.jsx `EXTRACTED`
- e2e-rbac-matrix.mjs `EXTRACTED`
- dailyOpsNetwork.test.js `EXTRACTED`
- e2e-ops-cutover.mjs `EXTRACTED`
- authRedirect.js `EXTRACTED`
- leftoverUxSeam.test.js `EXTRACTED`
- notifyRouting.js `EXTRACTED`
- rbacMatrix.test.js `EXTRACTED`
- teamLeadScope.test.js `EXTRACTED`
- inventoryBranchStock.test.js `EXTRACTED`
- adminScope.test.js `EXTRACTED`
- principalQaFlows.test.js `EXTRACTED`
- operationsLead.test.js `EXTRACTED`
- *…and 35 more `imports` connection(s) not listed (lowest-degree first to go)*

### indirect_call
- canAccessPos() `INFERRED`
- canEditQueueOperations() `INFERRED`
- canAccessCrm() `INFERRED`
- canEditFinanceBooks() `INFERRED`
- canManagePeople() `INFERRED`
- canAccessBookingBoard() `INFERRED`
- canManageSiteContent() `INFERRED`
- canViewPlanning() `INFERRED`
- canViewQueueBoard() `INFERRED`
- canAccessInquiries() `INFERRED`
- canAccessReports() `INFERRED`
- canManageBranches() `INFERRED`
- canAccessFloorBoard() `INFERRED`
- canManageMerchShop() `INFERRED`
- canAccessHistory() `INFERRED`
- canAccessAudit() `INFERRED`
- canViewAssignedTasks() `INFERRED`
- canViewVouchers() `INFERRED`
- canAccessAttendance() `INFERRED`
- canAccessMyAdvances() `INFERRED`
- *…and 12 more `indirect_call` connection(s) not listed (lowest-degree first to go)*

### references
- Authz bridge (FE ↔ DB) `INFERRED`
- `allowRoute` keys → permission functions `INFERRED`

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*