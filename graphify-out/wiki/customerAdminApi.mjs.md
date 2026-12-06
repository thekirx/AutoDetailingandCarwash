# customerAdminApi.mjs

> 16 nodes · cohesion 0.29

## Key Concepts

- **customerAdminApi.mjs** (36 connections) — `server/customerAdminApi.mjs`
- **handleManageCustomerRequest()** (14 connections) — `server/customerAdminApi.mjs`
- **requireActiveStaff()** (10 connections) — `server/staffAuth.mjs`
- **updateCustomer()** (7 connections) — `server/customerAdminApi.mjs`
- **updateVehicle()** (7 connections) — `server/customerAdminApi.mjs`
- **archiveOrRestoreCustomer()** (6 connections) — `server/customerAdminApi.mjs`
- **archiveVehicle()** (6 connections) — `server/customerAdminApi.mjs`
- **deleteCustomerPermanently()** (6 connections) — `server/customerAdminApi.mjs`
- **writeAudit()** (6 connections) — `server/customerAdminApi.mjs`
- **assertCustomerInBranchScope()** (4 connections) — `server/customerAdminApi.mjs`
- **requireCrmStaff()** (4 connections) — `server/customerAdminApi.mjs`
- **syncCustomerAuthUser()** (4 connections) — `server/customerAdminApi.mjs`
- **isMissingAuthUserError()** (3 connections) — `server/customerAdminApi.mjs`
- **listArchivedCustomers()** (2 connections) — `server/customerAdminApi.mjs`
- **createHarness()** (2 connections) — `tests/customerAdminCrud.test.js`
- **invoke()** (2 connections) — `tests/customerAdminCrud.test.js`

## Relationships

- [RBAC & Architecture Review](RBAC_&_Architecture_Review.md) (15 shared connections)
- [Vercel API Gateways](Vercel_API_Gateways.md) (14 shared connections)
- [customerAuth.js](customerAuth.js.md) (5 shared connections)
- [QA & Verification Scripts](QA_&_Verification_Scripts.md) (5 shared connections)
- [customerSignup.mjs](customerSignup.mjs.md) (4 shared connections)
- [Queue vs Detailing Domain Split](Queue_vs_Detailing_Domain_Split.md) (3 shared connections)
- [customerAuthLookup.mjs](customerAuthLookup.mjs.md) (2 shared connections)
- [Branch Scope & Notifications](Branch_Scope_&_Notifications.md) (1 shared connections)

## Source Files

- `server/customerAdminApi.mjs`
- `server/staffAuth.mjs`
- `tests/customerAdminCrud.test.js`

## Audit Trail

- EXTRACTED: 83 (99%)
- INFERRED: 1 (1%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*