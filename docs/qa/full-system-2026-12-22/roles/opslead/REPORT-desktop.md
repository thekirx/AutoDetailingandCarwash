# Role walk — opslead (operations_lead) — desktop

Local harness, scripted backend, writes refused (12 write attempts blocked). Chromium desktop 1280. 2026-12-23T01:21:32.389Z

**45 pages walked · 25 allowed · 20 denied · 2 FAIL · 1 WARN · 196 buttons clicked**

| Page | Allowed | Result | Buttons clicked | Notes | Screenshot |
|---|---|---|---|---|---|
| /operations/dashboard | no | ok | 0 |  | [operations-dashboard-desktop.jpg](operations-dashboard-desktop.jpg) |
| /operations/queue | yes | ok | 10 |  | [operations-queue-desktop.jpg](operations-queue-desktop.jpg) |
| /operations/queue/new | yes | ok | 9 |  | [operations-queue-new-desktop.jpg](operations-queue-new-desktop.jpg) |
| /operations/crew | yes | ok | 8 |  | [operations-crew-desktop.jpg](operations-crew-desktop.jpg) |
| /operations/employees | yes | ok | 8 |  | [operations-employees-desktop.jpg](operations-employees-desktop.jpg) |
| /operations/people | no | ok | 0 |  |  |
| /operations/branches | no | ok | 0 |  |  |
| /operations/cars | no | ok | 0 |  |  |
| /operations/vehicle-transfer | no | ok | 0 |  |  |
| /operations/system | yes | ok | 9 |  | [operations-system-desktop.jpg](operations-system-desktop.jpg) |
| /operations/audit | yes | ok | 9 |  | [operations-audit-desktop.jpg](operations-audit-desktop.jpg) |
| /operations/data-center | no | ok | 0 |  |  |
| /operations/inquiries | no | ok | 0 |  |  |
| /operations/attendance | yes | ok | 8 |  | [operations-attendance-desktop.jpg](operations-attendance-desktop.jpg) |
| /operations/my-advances | yes | ok | 6 |  | [operations-my-advances-desktop.jpg](operations-my-advances-desktop.jpg) |
| /operations/kpi | yes | ok | 10 |  | [operations-kpi-desktop.jpg](operations-kpi-desktop.jpg) |
| /operations/my-tasks | yes | ok | 7 |  | [operations-my-tasks-desktop.jpg](operations-my-tasks-desktop.jpg) |
| /operations/pos | yes | WARN | 10 | 1 controls without a name | [operations-pos-desktop.jpg](operations-pos-desktop.jpg) |
| /operations/merch-shop | no | ok | 0 |  |  |
| /operations/inventory | no | ok | 0 |  |  |
| /operations/approvals | no | ok | 0 |  |  |
| /operations/finance | yes | ok | 10 |  | [operations-finance-desktop.jpg](operations-finance-desktop.jpg) |
| /operations/monthly-payroll | no | ok | 0 |  |  |
| /operations/payslips | yes | ok | 5 |  | [operations-payslips-desktop.jpg](operations-payslips-desktop.jpg) |
| /operations/crm | yes | ok | 10 |  | [operations-crm-desktop.jpg](operations-crm-desktop.jpg) |
| /operations/bookings | yes | ok | 10 |  | [operations-bookings-desktop.jpg](operations-bookings-desktop.jpg) |
| /operations/planning | yes | ok | 10 |  | [operations-planning-desktop.jpg](operations-planning-desktop.jpg) |
| /operations/services | no | ok | 0 |  |  |
| /operations/products | no | ok | 0 |  |  |
| /operations/sms | yes | ok | 10 |  | [operations-sms-desktop.jpg](operations-sms-desktop.jpg) |
| /operations/settings | yes | ok | 5 |  | [operations-settings-desktop.jpg](operations-settings-desktop.jpg) |
| /operations/settings/pos | yes | ok | 6 |  | [operations-settings-pos-desktop.jpg](operations-settings-pos-desktop.jpg) |
| /operations/settings/daily-sheet | yes | FAIL | 0 | allowed by matrix but shows Lane closed | [operations-settings-daily-sheet-desktop.jpg](operations-settings-daily-sheet-desktop.jpg) |
| /operations/settings/payroll | yes | FAIL | 0 | allowed by matrix but shows Lane closed | [operations-settings-payroll-desktop.jpg](operations-settings-payroll-desktop.jpg) |
| /operations/content | no | ok | 0 |  |  |
| /operations/notifications | no | ok | 0 |  |  |
| /operations/history | yes | ok | 6 |  | [operations-history-desktop.jpg](operations-history-desktop.jpg) |
| /operations/broadcast | no | ok | 0 |  |  |
| /operations/reports | no | ok | 0 |  |  |
| /operations/rewards | no | ok | 0 |  |  |
| /operations/memberships | no | ok | 0 |  |  |
| /operations/vouchers | no | ok | 0 |  |  |
| /operations/reviews | yes | ok | 10 |  | [operations-reviews-desktop.jpg](operations-reviews-desktop.jpg) |
| /operations | yes | ok | 10 |  | [operations-desktop.jpg](operations-desktop.jpg) |
| /operations/my-pay | yes | ok | 10 |  | [operations-my-pay-desktop.jpg](operations-my-pay-desktop.jpg) |

## Write attempts made by this role (all refused by the harness, nothing reached a database)

- POST /rest/v1/rpc/cash_advance_ledger
- POST /rest/v1/rpc/get_crew_kpi
- POST /api/staff
