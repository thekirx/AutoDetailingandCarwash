# Automation Sweeps & Maintenance

> 78 nodes · cohesion 0.07

## Key Concepts

- **automationSweepApi.mjs** (40 connections) — `server/automationSweepApi.mjs`
- **birthdayGreetingsApi.mjs** (26 connections) — `server/birthdayGreetingsApi.mjs`
- **automationState.mjs** (24 connections) — `server/automationState.mjs`
- **bookingReminders.mjs** (24 connections) — `server/bookingReminders.mjs`
- **loadNotificationConfig()** (24 connections) — `server/notificationConfigApi.mjs`
- **rateVisitReminders.mjs** (24 connections) — `server/rateVisitReminders.mjs`
- **detailingBookingNotices.test.js** (20 connections) — `tests/detailingBookingNotices.test.js`
- **isWithinQuietHours()** (19 connections) — `src/lib/notificationConfig.js`
- **bookingRemindersApi.mjs** (17 connections) — `server/bookingRemindersApi.mjs`
- **maintenanceReminders.mjs** (16 connections) — `server/maintenanceReminders.mjs`
- **runRateVisitReminders()** (16 connections) — `server/rateVisitReminders.mjs`
- **scheduledRun.mjs** (16 connections) — `server/scheduledRun.mjs`
- **bookingLead.js** (16 connections) — `src/lib/bookingLead.js`
- **maintenanceRemindersApi.mjs** (15 connections) — `server/maintenanceRemindersApi.mjs`
- **automationSweep.test.js** (15 connections) — `tests/automationSweep.test.js`
- **recordAutomationJobRuns()** (13 connections) — `server/automationState.mjs`
- **executeAutomationSweep()** (13 connections) — `server/automationSweepApi.mjs`
- **runDetailingBookingReminders()** (12 connections) — `server/bookingReminders.mjs`
- **scheduledRunGate()** (12 connections) — `server/scheduledRun.mjs`
- **loadAutomationState()** (11 connections) — `server/automationState.mjs`
- **resolveRunTrigger()** (11 connections) — `server/scheduledRun.mjs`
- **daysUntilDue()** (11 connections) — `src/lib/paintMaintenance.js`
- **runMaintenanceReminders()** (10 connections) — `server/maintenanceReminders.mjs`
- **BookingCalendar.jsx** (10 connections) — `src/components/customer/BookingCalendar.jsx`
- **earliestBookableDay()** (10 connections) — `src/lib/bookingLead.js`
- *... and 53 more nodes in this community*

## Relationships

- [Vercel API Gateways](Vercel_API_Gateways.md) (56 shared connections)
- [BusyBee SMS Relay & Probes](BusyBee_SMS_Relay_&_Probes.md) (33 shared connections)
- [Web Push & Crypto Utils](Web_Push_&_Crypto_Utils.md) (29 shared connections)
- [QA & Verification Scripts](QA_&_Verification_Scripts.md) (18 shared connections)
- [maintenanceSchedulesApi.mjs](maintenanceSchedulesApi.mjs.md) (12 shared connections)
- [Booking Repository & Portal](Booking_Repository_&_Portal.md) (9 shared connections)
- [bookingReschedule.mjs](bookingReschedule.mjs.md) (6 shared connections)
- [BookingFloorBoard.jsx](BookingFloorBoard.jsx.md) (6 shared connections)
- [RBAC & Architecture Review](RBAC_&_Architecture_Review.md) (4 shared connections)
- [CustomerBookPage.jsx](CustomerBookPage.jsx.md) (3 shared connections)
- [PublicUtilityPage.jsx](PublicUtilityPage.jsx.md) (3 shared connections)
- [Ops Pickers & Form Results](Ops_Pickers_&_Form_Results.md) (2 shared connections)

## Source Files

- `scripts/notify-maintenance-due.mjs`
- `server/automationState.mjs`
- `server/automationSweepApi.mjs`
- `server/birthdayGreetingsApi.mjs`
- `server/bookingReminders.mjs`
- `server/bookingRemindersApi.mjs`
- `server/bookingRepo.mjs`
- `server/maintenanceReminders.mjs`
- `server/maintenanceRemindersApi.mjs`
- `server/notificationConfigApi.mjs`
- `server/pointsShop.mjs`
- `server/rateVisitReminders.mjs`
- `server/scheduledRun.mjs`
- `src/components/customer/BookingCalendar.jsx`
- `src/lib/bookingLead.js`
- `src/lib/maintenanceReminderDue.js`
- `src/lib/notificationConfig.js`
- `src/lib/paintMaintenance.js`
- `tests/automationSweep.test.js`
- `tests/birthdayCron.test.js`

## Audit Trail

- EXTRACTED: 404 (98%)
- INFERRED: 9 (2%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*