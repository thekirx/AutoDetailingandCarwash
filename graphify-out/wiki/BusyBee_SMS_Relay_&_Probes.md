# BusyBee SMS Relay & Probes

> 80 nodes · cohesion 0.05

## Key Concepts

- **notificationConfigApi.mjs** (44 connections) — `server/notificationConfigApi.mjs`
- **notificationConfig.js** (35 connections) — `src/lib/notificationConfig.js`
- **notificationConfig.test.js** (26 connections) — `tests/notificationConfig.test.js`
- **busybee.mjs** (22 connections) — `server/busybee.mjs`
- **handleNotificationConfigRequest()** (18 connections) — `server/notificationConfigApi.mjs`
- **notificationDiagnostics.mjs** (16 connections) — `server/notificationDiagnostics.mjs`
- **normalizeNotificationConfig()** (15 connections) — `src/lib/notificationConfig.js`
- **busybeeReminderSms.test.js** (14 connections) — `tests/busybeeReminderSms.test.js`
- **busybeeBalance()** (13 connections) — `server/busybee.mjs`
- **smoke-busybee.mjs** (12 connections) — `scripts/smoke-busybee.mjs`
- **busybeeSendSms()** (11 connections) — `server/busybee.mjs`
- **normalizePhMobile()** (11 connections) — `server/busybee.mjs`
- **gatherNotificationDiagnostics()** (10 connections) — `server/notificationDiagnostics.mjs`
- **check-busybee-egress.mjs** (9 connections) — `scripts/check-busybee-egress.mjs`
- **busybeeSendSmsDirect()** (9 connections) — `server/busybee.mjs`
- **busybeeRelayHandler.mjs** (9 connections) — `server/busybeeRelayHandler.mjs`
- **createDefaultNotificationConfig()** (8 connections) — `src/lib/notificationConfig.js`
- **sanitizeAutomationState()** (7 connections) — `server/automationState.mjs`
- **handleBusybeeRelayRequest()** (7 connections) — `server/busybeeRelayHandler.mjs`
- **isStatusSmsAllowedByConfig()** (7 connections) — `src/lib/notificationConfig.js`
- **pushPlatform.js** (7 connections) — `src/lib/pushPlatform.js`
- **busybeeErrorKind()** (6 connections) — `server/busybee.mjs`
- **diagnoseVapidConfig()** (6 connections) — `server/webPush.mjs`
- **resolveNotificationConfigRows()** (6 connections) — `src/lib/notificationConfig.js`
- **summarizeSubscriptionsByPlatform()** (6 connections) — `src/lib/pushPlatform.js`
- *... and 55 more nodes in this community*

## Relationships

- [Automation Sweeps & Maintenance](Automation_Sweeps_&_Maintenance.md) (33 shared connections)
- [Web Push & Crypto Utils](Web_Push_&_Crypto_Utils.md) (23 shared connections)
- [QA & Verification Scripts](QA_&_Verification_Scripts.md) (19 shared connections)
- [Vercel API Gateways](Vercel_API_Gateways.md) (19 shared connections)
- [Ops Pickers & Form Results](Ops_Pickers_&_Form_Results.md) (7 shared connections)
- [NotificationSettingsPanel](NotificationSettingsPanel.md) (5 shared connections)
- [e2e-real-customer-status-sms.mjs](e2e-real-customer-status-sms.mjs.md) (3 shared connections)
- [e2e-sales-bookings.mjs](e2e-sales-bookings.mjs.md) (1 shared connections)
- [Pass 2 Toward 100%](Pass_2_Toward_100_.md) (1 shared connections)
- [Principal progress — 2026-09-26](Principal_progress_—_2026-09-26.md) (1 shared connections)
- [push-audit-events.mjs](push-audit-events.mjs.md) (1 shared connections)

## Source Files

- `api/busybee-relay.js`
- `scripts/check-busybee-egress.mjs`
- `scripts/probe-busybee.mjs`
- `scripts/smoke-busybee.mjs`
- `server/automationState.mjs`
- `server/busybee.mjs`
- `server/busybeeRelayHandler.mjs`
- `server/notificationConfigApi.mjs`
- `server/notificationDiagnostics.mjs`
- `server/webPush.mjs`
- `src/lib/busybeeEgressPlan.js`
- `src/lib/notificationConfig.js`
- `src/lib/pushPlatform.js`
- `src/pages/notifications/NotificationSettingsPanel.jsx`
- `tests/busybeeEgressMode.test.js`
- `tests/busybeeRelayHandler.test.js`
- `tests/busybeeReminderSms.test.js`
- `tests/notificationConfig.test.js`

## Audit Trail

- EXTRACTED: 284 (99%)
- INFERRED: 2 (1%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*