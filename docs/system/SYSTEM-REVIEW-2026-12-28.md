# Whole-system review, 28 Dec 2026

What this answers: how each page, each role and each button fits together, whether the whole flow makes sense, and what is proven, fixed, or still open. It links to the detailed docs rather than repeating them.

**Verdict.** The system holds together. Every staff and customer page (56) has a purpose, a page note and a live walk. Every link a role sees opens a page that role may enter (one dead button was found and fixed, D-102). The car and customer flow runs from the booking to the payslip without a gap. The rough edges this review found are fixed (D-101 to D-108) and live: the three database changes were applied on 28 Dec after your yes, and the screens were deployed (build `hakumauto-g4rkbbij9`, both domains). The owner decisions still open are listed at the end.

## How it was checked

| Check | How | Result |
|---|---|---|
| Pages vs roles vs links | Script over the router (`src/App.jsx`), the permission rules (`allowRoute`) and every control the page walks recorded: each link a role sees is tested against the route that role may open | 3,845 live and 1,627 mock page visits: 1 dead button (D-102), now fixed |
| Buttons have names | Live walk counts unnamed controls; new test reads every screen's JSX (`tests/iconButtonNames.test.js`) | 2 bin-only Delete buttons (D-103), fixed; the walker now records which control is unnamed |
| Opening a page writes nothing | Live walks press no buttons and record every write | 0 writes on open in every live walk (26–28 Dec). Mock writes all came from pressing Save, Lock, Download or a switch |
| No permission (RLS) errors | Live walks fail any page with a 401/403, 5xx, PGRST or `violates row-level security` | 0 on 56 pages × every role and branch (26–28 Dec) |
| Assistant owners = Owner | Every Owner-only check in `src/` and `server/` (`tests/ownerOnlyScreenGates.test.js`), every Owner-only database rule (read-only query) | 20 screen gaps (D-104) fixed; an assistant owner with every grant opens exactly the Owner's 43 screens; the database side is the D-100 migration |
| Owner can audit them | `audit_logs` contents vs what assistant owners can now change | Most changes were not recorded (D-105); one database trigger now records them (rolled-back live proof 9/9) |
| Every device and browser | Full mock suite on 6 sizes + Firefox + WebKit; push and voice on all three engines | 2,009 passed, 1 failed (D-101, fixed; 42/42 under load) |
| Unit and contract tests | `npm test` | 3,578 passed, 0 failed |

## The system in one picture

```mermaid
flowchart LR
  subgraph Customer
    C1[Book online / app] --> C2[Follow the car live]
    C2 --> C3[Pickup + pay]
    C3 --> C4[Points, vouchers, referral]
    C4 --> C5[Maintenance + birthday reminders]
  end
  subgraph Shop floor
    T1[Team Lead: find or add customer and car] --> T2[Queue: wash → final check]
    T2 --> T3[For payment]
  end
  subgraph Front desk
    A1[Branch Admin: POS checkout] --> A2[Today's sales · ask to void]
    A2 --> A3[Daily Sheet: send at close]
  end
  subgraph Owner level
    O1[Owner / assistant owner: approve sheet, voids, expenses] --> O2[Finance books]
    O2 --> O3[Payroll and payslips]
    O1 --> O4[Audit log]
  end
  C1 --> T1
  T3 --> A1
  A3 --> O1
  O3 --> P[Crew and Team Lead see their pay]
  T2 -. status .-> C2
  A1 -. receipt, points .-> C4
  O2 -. KPI .-> K[Floor Insight]
```

Alerts along the way: the bell (in-app), web push on phones and computers, the POS voice line at payment, and BusyBee SMS to customers only (status, reminders; never to the owner). Detailed steps: [FLOWS.md](FLOWS.md). Money rules: [FINANCE.md](FINANCE.md). Validated diagrams: [daily sheet](../architecture/daily-sheet.workflow.html), [payroll period](../architecture/payroll-period.workflow.html), [shop day](../architecture/shop-day-flops.workflow.html), [platform](../architecture/hakum-platform.architecture.html).

## Each role

| Role | Screens | Their day in one line | Guide |
|---|---|---|---|
| Owner | 43 | Sees every branch, approves sheets, voids and expenses, runs payroll, sets the rules, reads the audit log | — |
| Assistant owner (Lucy, Robert, third) | 43 with every grant (all three hold all 21) | The Owner's access, area by area through grants the Owner can switch off; cannot change the Owner's account or approve a sheet they sent | [super-admin-asa.md](../guides/roles/super-admin-asa.md) |
| Branch Admin | 19 | Runs POS checkout, asks to void a wrong sale, sends the Daily Sheet at close; branch finance, crew attendance, stock and moving a car to another branch | [branch-admin.md](../guides/roles/branch-admin.md) |
| Operations Lead | 22 | Watches every branch's queue, bookings and KPIs, adds cars to the queue, sets POS options | [operations-lead.md](../guides/roles/operations-lead.md) |
| Team Lead | 15 | Finds or adds the customer and car, runs the queue to "for payment", clocks the crew | [team-lead.md](../guides/roles/team-lead.md) |
| Crew | 9 | Clocks in, works their tasks and forms, sees their own pay and advances | [crew-staff.md](../guides/roles/crew-staff.md) |
| Detailer | 7 | Works the detailing schedule, clocks in, sees own tasks and pay | [detailer.md](../guides/roles/detailer.md) |
| Customer Rep | 9 | Books customers and follows them up in CRM; sees the queue and history | [sales.md](../guides/roles/sales.md) |
| Marketing | 12 | Content, events, notifications and broadcasts, CRM groups | [marketing.md](../guides/roles/marketing.md) |
| Video Editor | 8 | Works their planning tasks and forms, clocks in, sees own pay | [video-editor.md](../guides/roles/video-editor.md) |
| Investor | 8 | Reads their branch's sales, finance, reports and bookings | [investor.md](../guides/roles/investor.md) |
| Customer | 13 app pages | Books, follows the car, pays, collects points and vouchers | [customer.md](../guides/roles/customer.md) |

"Screens" counts the staff pages a role may open (customer pages for the customer), from the same rules the router uses.

## Does each flow make sense?

| Flow | Makes sense? | Proof |
|---|---|---|
| Booking or walk-in → customer and car found or added → queue | Yes. One open ticket per plate (duplicate guard), car size sets the price | Mock journeys, live paid visit 24 Dec, `tests/` queue suites |
| Queue → for payment → POS → receipt → points | Yes. The voice line and the bell tell the desk; paid tickets lock; only Owner-level can adjust a finished ticket | `e2e/mock/notifications-push-voice.spec.js`, live paid visit |
| A wrong sale | Yes, now. The Branch Admin asks with a reason; the Owner or an assistant owner approves; every step is in the audit log (D-036) | `tests/saleVoid*.test.js`, rolled-back live proof; live after the migration |
| End of day → Daily Sheet → approval → Finance | Yes. A second person approves (the Owner alone may approve their own); returned sheets reopen for edits | Daily Sheet suites, [daily sheet diagram](../architecture/daily-sheet.lifecycle.html) |
| Payroll → payslips → crew sees pay | Yes. Locked periods need Owner-level to change, and those changes are now recorded (D-105) | Payroll suites, payslip journeys |
| Maintenance reminders | Yes. In-app and push first; one SMS only when those reach no one and the customer allows SMS (D-041) | `tests/maintenanceReminderDelivery.test.js` (11) |
| Birthday greetings | Yes, now. The job ran inside quiet hours and was always skipped (D-098); it now runs at 09:05 | `tests/cronQuietHours.test.js` |
| Notifications: bell, push, voice | Yes, on Chromium, Firefox and WebKit. iPhone Safari shows "Install app", because Apple allows push only from an installed app | `@browsers` tests, real push delivered to the service worker |
| Rights and audit | Yes, now. Assistant owners match the Owner per grant (D-100, D-104); the Owner sees what they change (D-105) | Guard tests and two rolled-back live proofs |

## Every page

Generated from the router, the permission rules, `page-notes.json` and the live walk galleries (`gen-review-table.mjs`). Who opens it: Owner, ASA (assistant owner, default grants), BA (Branch Admin), OL (Operations Lead), TL (Team Lead), Rep (Customer Rep), Crew, Mkt (Marketing), Det (Detailer), Vid (Video Editor), Inv (Investor).

| Page | What it is for | Who opens it | Page note | Last live walk |
|---|---|---|---|---|
| `/account` | Customer home: current visit, cars, points, vouchers and shortcuts. | Customer | [account.md](pages/account.md) | 2026-12-26 · 3 visits |
| `/account/blog` | Customer reads Hakum articles and car-care tips. | Customer | [account-blog.md](pages/account-blog.md) | 2026-12-26 · 3 visits |
| `/account/events` | Customer sees upcoming Hakum events and promos. | Customer | [account-events.md](pages/account-events.md) | 2026-12-26 · 7 visits |
| `/account/queue` | Customer follows their car live: queued, washing, final check, payment, done. | Customer | [account-queue.md](pages/account-queue.md) | 2026-12-26 · 3 visits |
| `/account/book` | Customer books a detailing or wash appointment for a saved car. | Customer | [account-book.md](pages/account-book.md) | 2026-12-26 · 3 visits |
| `/account/pickup/:id` | Customer pickup screen for one finished visit (what was done, what to pay, ready to collect). | Customer | [account-pickup-id.md](pages/account-pickup-id.md) | 2026-12-26 · 3 visits |
| `/account/loyalty` | Customer points balance, points shop and birthday reward. | Customer | [account-loyalty.md](pages/account-loyalty.md) | 2026-12-26 · 3 visits |
| `/account/referral` | Customer's referral link and the friends who joined through it. | Customer | [account-referral.md](pages/account-referral.md) | 2026-12-26 · 3 visits |
| `/account/vouchers` | Customer's vouchers: what they are worth and how to use them. | Customer | [account-vouchers.md](pages/account-vouchers.md) | 2026-12-26 · 3 visits |
| `/account/more` | Customer settings: profile, notifications (push and SMS), help, sign out. | Customer | [account-more.md](pages/account-more.md) | 2026-12-26 · 3 visits |
| `/account/cars` | Customer's saved cars and paint-maintenance schedule per car. | Customer | [account-cars.md](pages/account-cars.md) | 2026-12-26 · 3 visits |
| `/account/visit` | Customer's visit history. | Customer | [account-visit.md](pages/account-visit.md) | 2026-12-26 · 3 visits |
| `/account/visit/:id` | One past visit: services, crew, amount paid, rating. | Customer | [account-visit-id.md](pages/account-visit-id.md) | 2026-12-26 · 3 visits |
| `/operations` | Staff home: sends each role to its main screen (queue, dashboard, POS, tasks). | Owner, ASA, BA, OL, TL, Rep, Crew, Mkt, Det, Vid, Inv | [operations.md](pages/operations.md) | 2026-12-26 · 226 visits |
| `/operations/employees` | Employees and attendance hub: staff list, clock-ins, registrations. | Owner, ASA, BA, OL, TL, Crew, Det, Vid | [operations-employees.md](pages/operations-employees.md) | 2026-12-28 · 345 visits |
| `/operations/people` | Opens the Employees hub on the people list (older address kept working). | Owner, ASA | [operations-people.md](pages/operations-people.md) | 2026-12-28 · 50 visits |
| `/operations/branches` | Owner manages branches: details, hours, opening status, geofence. | Owner, ASA | [operations-branches.md](pages/operations-branches.md) | 2026-12-26 · 6 visits |
| `/operations/cars` | Opens the vehicle catalog (makes, models, sizes) inside Catalog & Inventory. | Owner, ASA | [operations-cars.md](pages/operations-cars.md) | 2026-12-28 · 21 visits |
| `/operations/vehicle-transfer` | Moves a car from one customer account to another (opens the Customers hub tab). | Owner, ASA, BA | [operations-vehicle-transfer.md](pages/operations-vehicle-transfer.md) | 2026-12-26 · 82 visits |
| `/operations/system` | System & data hub: audit log and data center. | Owner, ASA, BA, OL | [operations-system.md](pages/operations-system.md) | 2026-12-26 · 25 visits |
| `/operations/audit` | Audit log: who changed what, when, at which branch (opens in System & Data). | Owner, ASA, BA, OL | [operations-audit.md](pages/operations-audit.md) | 2026-12-26 · 25 visits |
| `/operations/data-center` | Data center: exports, imports and backups (opens in System & Data). | Owner | [operations-data-center.md](pages/operations-data-center.md) | 2026-12-26 · 7 visits |
| `/operations/inquiries` | Customer inquiries from the website (opens in the Customers hub). | Owner, ASA | [operations-inquiries.md](pages/operations-inquiries.md) | 2026-12-27 · 44 visits |
| `/operations/dashboard` | Owner and admin dashboard: today's cars, sales and alerts across branches. | Owner, ASA | [operations-dashboard.md](pages/operations-dashboard.md) | 2026-12-27 · 19 visits |
| `/operations/queue` | Team Lead's car wash queue: waiting, washing, final check, payment. | Owner, ASA, BA, OL, TL, Rep, Mkt, Inv | [operations-queue.md](pages/operations-queue.md) | 2026-12-28 · 189 visits |
| `/operations/queue/new` | Team Lead tickets a car: vehicle, customer, services, review. | Owner, ASA, OL, TL | [operations-queue-new.md](pages/operations-queue-new.md) | 2026-12-28 · 35 visits |
| `/operations/queue/:id` | One queue ticket: crew, status steps, services, send to payment. | Owner, ASA, BA, OL, TL | [operations-queue-id.md](pages/operations-queue-id.md) | 2026-12-28 · 55 visits |
| `/operations/attendance` | Attendance: clock in/out with geofence, today's crew (opens the Employees hub tab). | Owner, ASA, BA, OL, TL, Crew, Det, Vid | [operations-attendance.md](pages/operations-attendance.md) | 2026-12-28 · 277 visits |
| `/operations/my-advances` | Staff request and track their own cash advances. | Owner, ASA, BA, OL, TL, Crew, Det | [operations-my-advances.md](pages/operations-my-advances.md) | 2026-12-26 · 57 visits |
| `/operations/kpi` | Crew and branch performance: cars per crew, speed, ratings. | Owner, ASA, OL | [operations-kpi.md](pages/operations-kpi.md) | 2026-12-26 · 24 visits |
| `/operations/my-tasks` | Staff member's own tasks and assignments for the day. | Owner, ASA, OL, TL, Crew, Det, Vid | [operations-my-tasks.md](pages/operations-my-tasks.md) | 2026-12-26 · 48 visits |
| `/operations/pos` | Point of sale: take payment for tickets waiting to pay, add-ons, merch, cash/GCash/split. | Owner, ASA, BA, OL, Inv | [operations-pos.md](pages/operations-pos.md) | 2026-12-28 · 215 visits |
| `/operations/merch-shop` | Points-shop merchandise stock and claims (opens in the Rewards hub). | Owner, ASA | [operations-merch-shop.md](pages/operations-merch-shop.md) | 2026-12-26 · 22 visits |
| `/operations/inventory` | Catalog & inventory: services, prices, products, stock per branch, vehicle catalog. | Owner, ASA, BA | [operations-inventory.md](pages/operations-inventory.md) | 2026-12-28 · 90 visits |
| `/operations/approvals` | Approvals inbox: daily sheets, advances and other requests (opens in Finance). | Owner, ASA | [operations-approvals.md](pages/operations-approvals.md) | 2026-12-26 · 42 visits |
| `/operations/finance` | Finance: home, daily sheets, sales, reports, profit and loss, salaries, approvals. | Owner, ASA, BA, OL, Inv | [operations-finance.md](pages/operations-finance.md) | 2026-12-28 · 631 visits |
| `/operations/monthly-payroll` | Monthly payroll and payslips for all staff (opens the Finance salaries tab). | Owner | [operations-monthly-payroll.md](pages/operations-monthly-payroll.md) | 2026-12-26 · 21 visits |
| `/operations/payslips` | Staff see their own payslips. | Owner, ASA, BA, OL, TL, Rep, Crew, Mkt, Det, Vid | [operations-payslips.md](pages/operations-payslips.md) | 2026-12-26 · 66 visits |
| `/operations/crm` | Customers hub: customer list, history, SMS, inquiries, vehicle transfer. | Owner, ASA, BA, OL, TL, Rep, Mkt | [operations-crm.md](pages/operations-crm.md) | 2026-12-28 · 343 visits |
| `/operations/bookings` | Detailing board and booking calendar: appointments by day and status. | Owner, ASA, BA, OL, TL, Rep, Mkt, Det, Inv | [operations-bookings.md](pages/operations-bookings.md) | 2026-12-26 · 199 visits |
| `/operations/planning` | Team planner: weekly plan, events, forms and tasks. | Owner, ASA, BA, OL, TL, Rep, Crew, Mkt, Vid | [operations-planning.md](pages/operations-planning.md) | 2026-12-28 · 349 visits |
| `/operations/forms/results` | Answers to public forms and visit ratings. | Owner, ASA, BA, OL, TL, Rep, Crew, Mkt, Vid | [operations-forms-results.md](pages/operations-forms-results.md) | 2026-12-26 · 54 visits |
| `/operations/forms/results/:formSlug` | Answers to one public form. | Owner, ASA, BA, OL, TL, Rep, Crew, Mkt, Vid | [operations-forms-results-formSlug.md](pages/operations-forms-results-formSlug.md) | 2026-12-26 · 54 visits |
| `/operations/settings` | Settings hub for the owner and admins. | Owner, ASA, OL | [operations-settings.md](pages/operations-settings.md) | 2026-12-28 · 18 visits |
| `/operations/settings/tint-finder` | Settings for the public tint finder tool. | Owner, ASA | [operations-settings-tint-finder.md](pages/operations-settings-tint-finder.md) | 2026-12-28 · 6 visits |
| `/operations/settings/chatbot` | Settings for the website chatbot answers. | Owner, ASA | [operations-settings-chatbot.md](pages/operations-settings-chatbot.md) | 2026-12-28 · 6 visits |
| `/operations/settings/pos` | POS settings: payment methods, receipt, discounts. | Owner, ASA, OL | [operations-settings-pos.md](pages/operations-settings-pos.md) | 2026-12-28 · 18 visits |
| `/operations/settings/daily-sheet` | Daily sheet and pay rules: crew pool, commissions, expense categories. | Owner, ASA | [operations-settings-daily-sheet.md](pages/operations-settings-daily-sheet.md) | 2026-12-28 · 12 visits |
| `/operations/content` | Website content: blog posts, events, banners. | Owner, ASA, Mkt | [operations-content.md](pages/operations-content.md) | 2026-12-28 · 47 visits |
| `/operations/notifications` | Staff notification inbox and settings. | Owner, ASA, Mkt | [operations-notifications.md](pages/operations-notifications.md) | 2026-12-26 · 27 visits |
| `/operations/history` | Past tickets and visits, searchable. | Owner, ASA, BA, OL, TL, Rep, Mkt | [operations-history.md](pages/operations-history.md) | 2026-12-26 · 39 visits |
| `/operations/broadcast` | Send an announcement to staff or customers (in-app/push). | Owner, ASA, Mkt | [operations-broadcast.md](pages/operations-broadcast.md) | 2026-12-26 · 27 visits |
| `/operations/reports` | Reports: sales, services, branches, periods, exports. | Owner, ASA, Inv | [operations-reports.md](pages/operations-reports.md) | 2026-12-27 · 150 visits |
| `/operations/rewards` | Rewards hub: points shop, memberships, vouchers. | Owner, ASA, Inv | [operations-rewards.md](pages/operations-rewards.md) | 2026-12-28 · 78 visits |
| `/operations/memberships` | Membership plans and members (opens in the Rewards hub). | Owner, ASA | [operations-memberships.md](pages/operations-memberships.md) | 2026-12-26 · 22 visits |
| `/operations/vouchers` | Voucher campaigns and codes (opens in the Rewards hub). | Owner, ASA, Inv | [operations-vouchers.md](pages/operations-vouchers.md) | 2026-12-28 · 78 visits |

## Found and fixed in this review (live 28 Dec)

| Row | What | Fix |
|---|---|---|
| D-101 | First visit and every deploy downloaded 21 MB; "Enable alerts" could fail on a slow phone | Offline cache is the app only (6.5 MB); photos cached as viewed; push waits up to 45 s |
| D-102 | Crew saw a "Detailing Schedule" button they cannot open | Shown only to roles that may open Bookings |
| D-103 | Two bin-only Delete buttons had no name | Named; a JSX check fails on any new one |
| D-104 | Assistant owners still met 20 Owner-only screen checks | All follow the area's grant; a guard test fails on any new Owner-only check |
| D-105 | The Owner could not audit most changes | Database trigger records who, role and old and new values on 17 tables |
| D-060 | A Team Lead could not cancel a detailing booking on screen (the server allowed it) | Cancel shows at their own branch, before payment |
| D-062 | Two PPF packages did not start maintenance reminders; Paint Maintenance Package did not restart the clock | Both enrol; the package restarts the clock |
| D-067 | A redo ticket with nobody clocked in could not be cleared | A redo ticket can be cancelled with a reason |
| D-106 | 45 text boxes had no readable name (40 on POS settings, found live) | Each carries its visible label; a JSX scan fails on any new one |
| D-107 | Bookings calendar day headers 13 px tall on phone | At least 24 × 24 px |
| D-108 | Selected stage card label unreadable during its 0.15 s fade (2.93:1) | The fill switches at once |

## Not proven yet, and why

- **Applied and live, 28 Dec.** `20261228120000_sale_void_requests.sql`, `20261228130000_assistant_owner_parity.sql` and `20261228140000_sensitive_change_audit.sql`: each dry-run first, the who-sees-what snapshot identical before and after (18 accounts × 5 tables), the three live proofs pass (rolled back), advisors show only the three expected new sale-void functions. Live walk after the deploy: 781 of 788 page visits passed; the 7 failures were POS settings (fixed as D-106 and redeployed) and the parked public queue (D-088).
- **Not pressed live:** a real void, a real audit entry from a real change. Both happen the first time staff use them; the audit log will show them.
- **Push on a real phone.** Tested in three browser engines and delivered to the service worker. A real handset receiving it needs a person holding the phone.
- **SMS reaching a handset** (D-070). BusyBee reports "sent", but the December texts were not received.
- **Public pages** (landing, public queue): read and tested only, never edited (owner rule). Their findings are parked (D-088; two unnamed rail buttons in D-103).

## Still to decide

- **The owner** (changes what reaches people, or sends real messages): B-003 bell noise (only 4 of 2,597 alerts ever read), B-004 booking reminders by SMS, whether to send the 75 December birthday greetings that were missed (D-098).
- **Left to Claude** ("decide without asking me"): all 11 decided on 28 Dec ([DECISIONS.md](DECISIONS.md)). Three changed the code (D-060, D-062, D-067); six stay as they are, with the reason written down; two end in a switch that is yours: open sign-up off in Supabase Auth (D-007), and whether to text counter customers an account invite (D-045).
