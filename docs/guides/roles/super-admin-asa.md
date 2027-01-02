# Super Admin / Assistant Super Admin

**Home:** Super Admin `/operations/dashboard` (Floor Board). General Admin (Assistant Super Admin) `/operations/queue` — no Floor Board.  
**Shell:** CommandShell  
**Device:** Desktop-first  
**Contract:** `docs/OPS/RBAC-MATRIX.md`

## Nav

Floor Insight · Carwash Queue · Detailing · Team Planner · POS · Financials · Catalog & Inventory · Payslips · Employees · Customers · Rewards · Reviews · Branches · Content · Settings · History · Notifications · System & Data

Retired from this nav: **Console** (off since the Floor Board became the landing surface) and **Payroll / Crew** (`canAccessConsole()` returns `false`; `crew` is denied).

## Daily flow

1. Floor Board / Queue as needed  
2. Financials (`/operations/finance`: Overview & Books → Daily sheets approve/return; **Monthly salaries** `?tab=salaries`; **Approvals** `?tab=approvals` (sale voids a Branch Admin asked for, and restock); **Reports** `?tab=reports`). Daily Sheet expenses choose Cash vs GCash.  
3. Rewards (`/operations/rewards`) — expandable dropdown for **Memberships & Loyalty**, **Vouchers** (create promo codes with use limit, date window, wash/detailing/service scope, percent/fixed/free; Team Lead applies them on the queue and POS consumes a use on sale), **Sellables for Points**, and **Referrals & Bonuses**.  
4. Catalog & Inventory (`/operations/inventory`) — expandable dropdown for **Services & Packages**, **Detailing Packages**, **Merch & Sellables** (with branch on-hand per row), **Vehicle List** (master make/model sizes), and **Sunday Recon** for chemicals. SA can Lock / Unlock catalog + restock (audit + inbox).  
5. System & Data (`/operations/system`) — **Audit log** and **Data Center** (Owner, or an assistant owner with `rbac_edit`).  
6. Employees (`/operations/employees`) — expandable dropdown for **Attendance**, **Register**, **Employee list**, **RBAC & roles**, and **Settings**.  
7. Customers (`/operations/crm`) — expandable dropdown for **Directory**, **Transfer car**, **Inquiries**, and **SMS**.  
8. Settings (`/operations/settings`) — Owner (`BossMich`) can toggle the **Hakum Concierge Chatbot** ON or OFF globally across public and customer app pages and customize its greeting, accent preset, Facebook/Messenger human handoff URLs (`https://www.facebook.com/profile.php?id=61573318005308`), non-invasive featured product spotlight, and suggested prompts at `/operations/settings/chatbot` (`app_settings.chatbot_widget`), manage **Tint Finder** (`/operations/settings/tint-finder`), save birthday once under Account, and set Daily Sheet / POS / Attendance rules.  
9. Notifications (`/operations/notifications`)

## ASA

Cannot exceed grants. `rbac_edit` required to edit other ASA grants.

**Same access as the Owner, per grant (owner rule 28 Dec, D-100).** An assistant owner holding an area’s grant can do what the Owner can there: change a paid or cancelled ticket and correct stages (`pos`); vehicle list and locked catalog (`services_merch`); attendance roles (`people`); owner actions in the planner and form results (`planning_edit`); approve or void a sale, reopen an accepted Daily Sheet, approve expense reports, change locked expenses (`finance_write`); tint, chatbot and site settings (`content`); referral settings (`crm`); see and send anyone’s notifications (`notifications`); roles and the Data Center (`rbac_edit`); Floor Board and month KPI (`kpi_all`). Rights come from the grant, never from a name. Every one of these is in the audit log the Owner reads.

Approving a Daily Sheet needs `finance_view`. Setting daily rates or editing Daily sheet rules needs `finance_write`. See `docs/OPS/MONEY-CONTRACT.md`.

## Merch shop
Manage app-only points items, real photos, descriptions, sizes, points, visibility, and branch stock using the usual stock controls. Requires the services_merch grant. Waiting pickups show masked codes: ask the customer for their code, enter it, then Hand over. This never creates a sale. Holds expire after ten days and return stock and points automatically; customers cannot cancel.

## What you can do that used to be Owner-only (28 Dec)

With the matching grant (all on for Lucy, Robert and the third assistant owner): Lock inventory and Lock merch, the vehicle catalog (`services_merch`); approve, reject and mark paid expense reports, override a sent Daily Sheet, edit locked expenses, payroll after lock, delete a cash advance request (`finance_write`); the loyalty program (`memberships`) and referral settings (`crm`); Chatbot and Tint Finder settings (`content`); the SMS balance and SMS settings (`notifications`); the monthly crew and branch KPIs on the Floor Insight (`kpi_all`); adjusting a finished ticket (`pos`); People, role templates and revoking a role override (`rbac_edit`, which the Owner turns on per person). You cannot change the Owner's account, and you cannot approve a Daily Sheet you sent yourself. Since 28 Dec (D-105) every change you make in these areas is in the audit log the Owner reads (System → Audit log): who, your role, the old and the new value. POS sales, Daily Sheets and overrides are already recorded.
