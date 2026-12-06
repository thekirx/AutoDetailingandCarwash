# Queue vs Detailing Domain Split

> 78 nodes · cohesion 0.05

## Key Concepts

- **serviceKinds.js** (57 connections) — `src/lib/serviceKinds.js`
- **servicePricing.js** (39 connections) — `src/lib/servicePricing.js`
- **ServicesManagePage()** (34 connections) — `src/pages/ServicesManagePage.jsx`
- **normalizePricingSize()** (33 connections) — `src/lib/servicePricing.js`
- **resolveServicePriceMinor()** (28 connections) — `src/lib/servicePricing.js`
- **serviceKindFromPayCategory()** (23 connections) — `src/lib/serviceKinds.js`
- **serviceKinds.test.js** (20 connections) — `tests/serviceKinds.test.js`
- **posCatalogTabs.test.js** (17 connections) — `tests/posCatalogTabs.test.js`
- **servicePricing.test.js** (15 connections) — `tests/servicePricing.test.js`
- **filterFloorDetailingServices()** (14 connections) — `src/lib/serviceKinds.js`
- **filterPosBayCatalog()** (14 connections) — `src/lib/serviceKinds.js`
- **filterPosDetailingCatalog()** (12 connections) — `src/lib/serviceKinds.js`
- **ServiceKindPicker.jsx** (10 connections) — `src/components/ServiceKindPicker.jsx`
- **catalogLineKind()** (10 connections) — `src/lib/serviceKinds.js`
- **formatSizePriceRange()** (9 connections) — `src/lib/servicePricing.js`
- **Cross-Cutting Observations** (8 connections) — `ARCHITECTURAL_ANALYSIS_REPORT.md`
- **Key Patterns** (8 connections) — `ARCHITECTURAL_ANALYSIS_REPORT.md`
- **serviceHasSizePricing()** (8 connections) — `src/lib/servicePricing.js`
- **Architectural Analysis Report: AutoDetailingandCarwash** (7 connections) — `ARCHITECTURAL_ANALYSIS_REPORT.md`
- **modifyServiceOptions()** (7 connections) — `src/lib/posSale.js`
- **groupServicesByKind()** (7 connections) — `src/lib/serviceKinds.js`
- **isDetailingPayCategory()** (7 connections) — `src/lib/serviceKinds.js`
- **availablePricingSizes()** (7 connections) — `src/lib/servicePricing.js`
- **sizePricesMap()** (7 connections) — `src/lib/servicePricing.js`
- **4. Booking/Detailing Separation (`src/lib/serviceKinds.js`)** (6 connections) — `ARCHITECTURAL_ANALYSIS_REPORT.md`
- *... and 53 more nodes in this community*

## Relationships

- [Auth Provider & Session Context](Auth_Provider_&_Session_Context.md) (24 shared connections)
- [PosPage.jsx](PosPage.jsx.md) (21 shared connections)
- [queueApi.js](queueApi.js.md) (20 shared connections)
- [QA & Verification Scripts](QA_&_Verification_Scripts.md) (20 shared connections)
- [CRM Notes & Ops Chrome](CRM_Notes_&_Ops_Chrome.md) (15 shared connections)
- [Branch & Vehicle Admin APIs](Branch_&_Vehicle_Admin_APIs.md) (14 shared connections)
- [BookingBoardPage](BookingBoardPage.md) (12 shared connections)
- [Booking Repository & Portal](Booking_Repository_&_Portal.md) (11 shared connections)
- [posSale.js](posSale.js.md) (9 shared connections)
- [queueLogic.js](queueLogic.js.md) (9 shared connections)
- [CustomerBookPage.jsx](CustomerBookPage.jsx.md) (9 shared connections)
- [Branch Scope & Notifications](Branch_Scope_&_Notifications.md) (8 shared connections)

## Source Files

- `ARCHITECTURAL_ANALYSIS_REPORT.md`
- `docs/plans/2026-10-29-shop-day-readiness.md`
- `src/components/ServiceKindPicker.jsx`
- `src/lib/adminApi.js`
- `src/lib/bookingContacts.js`
- `src/lib/posSale.js`
- `src/lib/serviceKinds.js`
- `src/lib/servicePricing.js`
- `src/pages/BookingBoardPage.jsx`
- `src/pages/OperationsPages.jsx`
- `src/pages/ServicesManagePage.jsx`
- `src/queue/queueLogic.js`
- `tests/posCatalogTabs.test.js`
- `tests/serviceKinds.test.js`
- `tests/servicePricing.test.js`

## Audit Trail

- EXTRACTED: 383 (92%)
- INFERRED: 34 (8%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*