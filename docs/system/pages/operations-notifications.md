# `/operations/notifications` — NotificationsPage

**What it is for:** Staff notification inbox and settings.

**Who can open it:** Owner (Super Admin), Assistant Super Admin, Marketing

**Permission key:** notifications · **Area:** operations

**Last walk:** Owner (Super Admin) on desktop-1440: PASS · Assistant Super Admin on desktop-1440: PASS · Marketing on desktop-1440: PASS · Owner (Super Admin) on iphone-390: PASS · Assistant Super Admin on iphone-390: PASS · Marketing on iphone-390: PASS · Owner (Super Admin) on laptop-1024: PASS · Assistant Super Admin on laptop-1024: PASS · Marketing on laptop-1024: PASS

## Controls on the page (106, from the Owner (Super Admin) walk on desktop-1440)

| Control | Name | Goes to | Disabled |
|---|---|---|---|
| button | Toggle quick QA role switcher |  |  |
| a | Hakum Auto Care home | /operations/dashboard |  |
| button | Sidebar smart search |  |  |
| a | Floor Insight | /operations/dashboard |  |
| a | Carwash Queue | /operations/queue |  |
| a | Detailing | /operations/bookings |  |
| a | Team Planner | /operations/planning |  |
| a | POS | /operations/pos |  |
| a | Financials | /operations/finance |  |
| button | Expand Financials |  |  |
| a | Overview & Books | /operations/finance |  |
| a | Monthly salaries | /operations/finance?tab=salaries |  |
| a | Approvals | /operations/finance?tab=approvals |  |
| a | Reports | /operations/finance?tab=reports |  |
| button | Hide extra modules |  |  |
| a | Catalog & Inventory | /operations/inventory |  |
| button | Expand Catalog & Inventory |  |  |
| a | Services & Packages | /operations/inventory?tab=services&scope=bay |  |
| a | Detailing Packages | /operations/inventory?tab=services&scope=detailing |  |
| a | Merch & Sellables | /operations/inventory?tab=merch |  |
| a | Vehicle List | /operations/inventory?tab=cars |  |
| a | Sunday Recon | /operations/inventory?tab=recon |  |
| a | Payslips | /operations/payslips |  |
| a | Employees | /operations/employees |  |
| button | Expand Employees |  |  |
| a | Attendance | /operations/employees |  |
| a | Register | /operations/employees?tab=register |  |
| a | Employee list | /operations/employees?tab=employees |  |
| a | RBAC & roles | /operations/employees?tab=access |  |
| a | Settings | /operations/employees?tab=settings |  |
| a | Customers | /operations/crm |  |
| button | Expand Customers |  |  |
| a | Directory | /operations/crm |  |
| a | Transfer car | /operations/crm?tab=transfer |  |
| a | Inquiries | /operations/crm?tab=inquiries |  |
| a | SMS | /operations/crm?tab=sms |  |
| a | Rewards | /operations/rewards |  |
| button | Expand Rewards |  |  |
| a | Memberships | /operations/rewards |  |
| a | Vouchers | /operations/rewards?tab=vouchers |  |
| a | Points shop | /operations/rewards?tab=points-shop |  |
| a | Referrals | /operations/rewards?tab=referrals |  |
| a | Branches | /operations/branches |  |
| a | Content | /operations/content |  |
| a | Settings | /operations/settings |  |
| a | History | /operations/history |  |
| a | Notifications | /operations/notifications |  |
| a | System & Data | /operations/system |  |
| button | Account |  |  |
| button | Sign out |  |  |
| button | Open navigation menu |  |  |
| button | Open command menu |  |  |
| button | Blocked |  | yes |
| button | Notifications |  |  |
| button | Account menu |  |  |
| tab | Settings |  |  |
| tab | Reminders |  |  |
| tab | Templates |  |  |
| tab | Broadcast |  |  |
| button | Refresh |  |  |
| input | HAKUM |  | yes |
| switch | Customer Booking Status SMS (BusyBee) |  | yes |
| switch | Web Push Delivery (Staff & Customers) |  | yes |
| switch | Detailing & PPF |  | yes |
| switch | Services |  | yes |
| switch | Packages |  | yes |
| switch | Booking received SMS trigger |  | yes |
| switch | Booking confirmed SMS trigger |  | yes |
| switch | Checked in / In queue SMS trigger |  | yes |
| switch | Service in progress SMS trigger |  | yes |
| switch | Final QC inspection SMS trigger |  | yes |
| switch | Ready for payment SMS trigger |  | yes |
| switch | Service complete SMS trigger |  | yes |
| switch | Booking cancelled SMS trigger |  | yes |
| switch | Progress photos ready SMS trigger |  | yes |
| select | 05:0006:0007:0008:0009:0010:0011:0012:0013:0014:0015:0016:00 |  | yes |
| button | Hybrid (Cron + App Sweep)Runs via scheduled Vercel/Supabase  |  | yes |
| button | Scheduled Cron OnlyOnly executes from Vercel Cron, Supabase  |  | yes |
| button | Coded App Sweep OnlyRuns purely from Operations activity swe |  | yes |
| button | 14d |  | yes |
| button | 7d |  | yes |
| button | 5d |  | yes |
| button | 3d |  | yes |
| button | 2d |  | yes |
| button | 1d |  | yes |
| switch | Detailing Advance Reminders |  | yes |
| input | 30 |  | yes |
| input | 30 |  | yes |
| switch | Paint Maintenance Reminders |  | yes |
| input | on |  | yes |
| input | on |  | yes |
| switch | Daily Birthday Perks & Greetings |  | yes |
| input | 15 |  | yes |
| input | 6 |  | yes |
| switch | Post-Visit Review Prompt |  | yes |
| input | 2 |  | yes |
| switch | Points Shop Pickup Expiry & Reminders |  | yes |
| input | 22:00 |  | yes |
| input | 07:00 |  | yes |
| switch | Manila Quiet Hours (UTC+8) |  | yes |
| button | Blocked |  | yes |
| button | Run Due Sweep |  | yes |
| button | Run now |  | yes |
| button | Run now |  | yes |
| button | Run now |  | yes |
| button | Run now |  | yes |

Pressed in the walk: Toggle Sidebar · Search ⌘K · Notifications · Account menu · Settings · Reminders · Reminders · Templates · Broadcast · Customers only · Employees only · Employees & Customers  
Not pressed (destructive or disabled — covered by journeys): Blocked
