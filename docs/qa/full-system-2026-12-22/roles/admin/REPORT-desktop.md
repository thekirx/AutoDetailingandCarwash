# Role walk — admin (admin) — desktop

Local harness, scripted backend, writes refused (88 write attempts blocked). Chromium desktop 1280. 2026-12-23T03:20:15.884Z

**45 pages walked · 22 allowed · 23 denied · 0 FAIL · 3 WARN · 202 buttons clicked**

| Page | Allowed | Result | Buttons clicked | Notes | Screenshot |
|---|---|---|---|---|---|
| /operations/dashboard | no | ok | 0 |  | [operations-dashboard-desktop.jpg](operations-dashboard-desktop.jpg) |
| /operations/queue | yes | ok | 10 |  | [operations-queue-desktop.jpg](operations-queue-desktop.jpg) |
| /operations/queue/new | no | ok | 0 |  |  |
| /operations/crew | yes | ok | 9 |  | [operations-crew-desktop.jpg](operations-crew-desktop.jpg) |
| /operations/employees | yes | ok | 9 |  | [operations-employees-desktop.jpg](operations-employees-desktop.jpg) |
| /operations/people | no | ok | 0 |  |  |
| /operations/branches | no | ok | 0 |  |  |
| /operations/cars | no | ok | 0 |  |  |
| /operations/vehicle-transfer | yes | ok | 10 |  | [operations-vehicle-transfer-desktop.jpg](operations-vehicle-transfer-desktop.jpg) |
| /operations/system | yes | ok | 9 |  | [operations-system-desktop.jpg](operations-system-desktop.jpg) |
| /operations/audit | yes | ok | 9 |  | [operations-audit-desktop.jpg](operations-audit-desktop.jpg) |
| /operations/data-center | no | ok | 0 |  |  |
| /operations/inquiries | no | ok | 0 |  |  |
| /operations/attendance | yes | ok | 9 |  | [operations-attendance-desktop.jpg](operations-attendance-desktop.jpg) |
| /operations/my-advances | yes | ok | 6 |  | [operations-my-advances-desktop.jpg](operations-my-advances-desktop.jpg) |
| /operations/kpi | no | ok | 0 |  |  |
| /operations/my-tasks | no | ok | 0 |  |  |
| /operations/pos | yes | WARN | 10 | 2 controls without a name | [operations-pos-desktop.jpg](operations-pos-desktop.jpg) |
| /operations/merch-shop | no | ok | 0 |  |  |
| /operations/inventory | yes | ok | 10 |  | [operations-inventory-desktop.jpg](operations-inventory-desktop.jpg) |
| /operations/approvals | no | ok | 0 |  |  |
| /operations/finance | yes | ok | 10 |  | [operations-finance-desktop.jpg](operations-finance-desktop.jpg) |
| /operations/monthly-payroll | no | ok | 0 |  |  |
| /operations/payslips | yes | ok | 5 |  | [operations-payslips-desktop.jpg](operations-payslips-desktop.jpg) |
| /operations/crm | yes | ok | 10 |  | [operations-crm-desktop.jpg](operations-crm-desktop.jpg) |
| /operations/bookings | yes | ok | 10 |  | [operations-bookings-desktop.jpg](operations-bookings-desktop.jpg) |
| /operations/planning | yes | ok | 10 |  | [operations-planning-desktop.jpg](operations-planning-desktop.jpg) |
| /operations/services | yes | ok | 10 |  | [operations-services-desktop.jpg](operations-services-desktop.jpg) |
| /operations/products | yes | ok | 10 |  | [operations-products-desktop.jpg](operations-products-desktop.jpg) |
| /operations/sms | yes | ok | 10 |  | [operations-sms-desktop.jpg](operations-sms-desktop.jpg) |
| /operations/settings | no | ok | 0 |  |  |
| /operations/settings/pos | no | ok | 0 |  |  |
| /operations/settings/daily-sheet | no | ok | 0 |  |  |
| /operations/settings/payroll | no | ok | 0 |  |  |
| /operations/content | no | ok | 0 |  |  |
| /operations/notifications | no | ok | 0 |  |  |
| /operations/history | yes | ok | 6 |  | [operations-history-desktop.jpg](operations-history-desktop.jpg) |
| /operations/broadcast | no | ok | 0 |  |  |
| /operations/reports | no | ok | 0 |  |  |
| /operations/rewards | no | ok | 0 |  |  |
| /operations/memberships | no | ok | 0 |  |  |
| /operations/vouchers | no | ok | 0 |  |  |
| /operations/reviews | yes | ok | 10 |  | [operations-reviews-desktop.jpg](operations-reviews-desktop.jpg) |
| /operations | yes | WARN | 10 | 2 controls without a name | [operations-desktop.jpg](operations-desktop.jpg) |
| /operations/my-pay | yes | WARN | 10 | 2 controls without a name | [operations-my-pay-desktop.jpg](operations-my-pay-desktop.jpg) |

## Write attempts made by this role (all refused by the harness, nothing reached a database)

- POST /rest/v1/rpc/staff_birthdays_month
- POST /rest/v1/rpc/crew_day_card_snapshot
- POST /rest/v1/rpc/cash_advance_ledger
- POST /api/vehicle-transfer
- POST /api/staff
