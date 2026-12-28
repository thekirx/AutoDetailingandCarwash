# One shop day in plain words — who does what, in order

This is the short version of `06-DAILY-OPERATIONS-SCRIPT.md` (45 steps). It says who owns each moment of the day, what they press, what the customer sees, and what is already tested. Source of truth for permissions: `src/auth/permissions.js`; the table below was printed from it, not written by hand.

## The day in 7 stages

| # | Stage | Who does it | Where | What happens | Customer sees | Tested |
|---|---|---|---|---|---|---|
| 1 | **Clock in** | Crew, Detailer, Team Lead (TL), Branch Admin | Attendance (phone, inside the branch geofence) | Time-in is saved as Present, or Late after 5 minutes past shift start (Manila time). Absent or not clocked in = **cannot be put on a car**. | – | rules: yes (`fullDaySimulation`) · real phone/geofence: **blocked** |
| 2 | **Open the ticket** | **TL only** (Owner, Asst Super Admin and Ops Lead can also edit the queue; the Branch Admin cannot) | Carwash Queue → New | Pick/enter the car and service. One open ticket per plate. Gets queue number. Status **Waiting**. | Queue number, step "Queued"; SMS/push | UI: yes (scripted) |
| 3 | **Wash** | TL assigns present crew; crew work the car | Queue → Start; crew see it in My Tasks | **Waiting → In progress → Final check**. Cannot start without a present crew member (detailing/PPF exempt). Redo goes back from Final check. | Steps "Washing", "Checking"; shop TV (plate + service only) | UI: yes (scripted) |
| 4 | **Send to payment** | **TL only** (the database refuses anyone else) | Final check → Send to pay | Ticket becomes **For payment** and appears at the cashier. TL does not see it any more. | Step "Payment"; SMS "ready to pay" | UI: yes (scripted) · who-can: yes |
| 5 | **Take payment** | **Branch Admin** at the counter (Owner and Asst Super Admin can too; Ops Lead only views) | POS → Waiting to pay | Cart is the ticket's line, add-ons optional. Cash / GCash / card / **split** (must add up). Discount needs reason; only Owner / Asst SA can give it. Sale is **Paid**; ticket **Completed**. | Receipt, loyalty points, "thank you" | UI: yes (scripted) · rules: yes (25 checks) |
| 6 | **Close the day** | Branch Admin fills; Owner or Asst SA approves (never the same person who submitted, except the Owner) | POS → Daily Sheet, then Finance → Daily sheets | Money-in is automatic from paid sales. Admin adds expenses, pay-crew rows, cash advances, counted cash → **Submit**. Reviewer **Approves** or **Returns** with a note. Approve posts expenses and salaries once, dated to that day. | – | rules: yes (to the peso) · live submit/approve: **blocked** |
| 7 | **Finance and pay** | Owner (Payroll page, Finance write); Asst SA (approve cash advances, finance by grant); each person sees only their own payslips | Finance, Payroll, My payslips | P&L = paid sales minus posted expenses; cash advances are **not** expenses. | – | rules: yes · live: **blocked** |

Customer side of the same day: **book or walk in → see the ticket step by step (`/account/queue`, or the public queue page) → get SMS/push → pay at the counter → points and a rate-the-visit prompt next day.** The shop TV shows plate + service per lane and is only for a landscape screen of 900 px or wider.

## Who can do what (printed from the code)

```
step                         Owner  AsstSA BrAdm  OpsLd  TL     Crew   Detail Sales  Mktg   Video  Invest
1 Clock in/out (own)         -      -      yes    -      yes    yes    yes    -      -      yes    -
1 See attendance roster      yes    yes    yes    yes    yes    yes    yes    -      -      yes    -
1 Override attendance        yes    yes    yes    yes    -      -      -      -      -      -      -
2 Open queue page            yes    yes    -      yes    yes    -      -      -      -      -      -
2 Edit tickets / assign crew yes    yes    -      yes    yes    -      -      -      -      -      -
2 See For-payment lane       yes    yes    yes    yes    -      -      -      -      -      -      yes
3 Open POS                   yes    yes    yes    yes    -      -      -      -      -      -      -
3 Charge a sale              yes    yes    yes    -      -      -      -      -      -      -      -
3 Give discount              yes    yes    -      -      -      -      -      -      -      -      -
4 Fill Daily Sheet           yes    yes    yes    -      -      -      -      -      -      -      -
4 Approve Daily Sheet        yes    yes    -      -      -      -      -      -      -      -      -
5 Open Finance               yes    yes    yes    yes    -      -      -      -      -      -      yes
5 Write in Finance           yes    -      yes    -      -      -      -      -      -      -      -
6 Payroll page               yes    -      -      -      -      -      -      -      -      -      -
6 Approve cash advance       yes    yes    -      -      -      -      -      -      -      -      -
6 My payslips                yes    yes    yes    yes    -      -      -      yes    yes    yes    -
7 CRM / customers            yes    yes    yes    yes    yes    -      -      yes    yes    -      -
7 Bookings board             yes    yes    yes    yes    yes    -      yes    yes    yes    -      yes
```

Asst Super Admin shows the default grants; the real person's grants (and Lucy / Robert, who are always allowed on the sheet) change some cells.

## Things in this flow that are easy to get confused by

1. **The Branch Admin never opens the queue.** They only get a car once the TL sends it to payment. If the TL has not sent it, the cashier cannot see it.
2. **Only the TL can send to payment**, and the database enforces it (`send_queue_ticket_to_payment`, TL-only check). If the TL is absent, off shift or their phone dies, nobody else can move a ticket forward to the cashier. The Owner/Asst SA/Ops Lead/Branch Admin can pull a ticket back (override) but only to Waiting / In progress / Final check, not to For payment. **Owner decision D-031.** (Covered now by tests of who can and cannot, not yet by a fallback.)
3. **The Owner and Asst SA do not clock in** (no attendance). Branch Admin, TL, Crew, Detailer and Video editor do.
4. **Ops Lead sees POS and the For-payment lane but cannot charge**; Sales sees CRM and bookings but not the queue.
5. **The sheet is per day and per branch.** Expenses go into the books on the sheet's day, even if approved later.
6. **Crew pay (wash pool) is a share of the line prices**, so a manager's discount on a ticket does not reduce what crew earn (D-028, owner decision).

## What is proven and what is not

| Level | Status |
|---|---|
| Rules (clock-in gating, ticket steps, customer stepper, TV/queue privacy, SMS text, TL → POS line, cash/GCash/split/discount/refund, sheet totals, cash and GCash left, cash advances, over/short, three roll-ups agree) | **Proven** in `tests/fullDaySimulation.test.js` (25 checks) plus the existing 3,100+ unit tests |
| Screens, in the order of the day: TL creates a ticket → crew required → start → final check → send to payment; crew clock-in inside / outside the geofence / spoofed; customer sees the car at Washing, Payment and Completed; Branch Admin POS pay with change and add-ons; Branch Admin Daily Sheet shows Net sales, Cash left, GCash left, Net profit that equal the day's sales; Owner approves, the ASA who filed a sheet cannot approve it, Branch Admin has no review inbox; customer booking and rewards | **Proven** in the scripted browser suite (`npm run verify -- flow`, 2 viewports; writes are simulated) |
| What the customer is told at each step (SMS, inbox, push), mutes and opt-outs, provider failures, staff notices, plain-ASCII SMS | **Proven** locally against a fake database and fake SMS provider (`docs/qa/CUSTOMER-NOTIFICATIONS.md`); real delivery to a phone is **not** proven |
| Finance screens for the day (Home, Sales, Reports, Profit and loss, Daily sheets) show figures that equal the sales, to the centavo, on desktop and phone, with screenshots | **Proven** against hand-computed view rows (`e2e-evidence/finance-day/`); the SQL views themselves are read, not run (D-047) |
| Edge money cases (Manila midnight, centavos, split tender, cash advances, over/short, 600 random days all agreeing) | **Proven** in `tests/dayEdgeScenarios.test.js` |
| Every page and button for the Owner, Asst Super Admin, Branch Admin and 9 other roles on phone and desktop | **Proven** by the role walk (0 failures except Ops Lead D-024) |
| Real database, real phone clock-in, real SMS and push, Joax Cuady / DB4135 end to end, Daily Sheet submit → approve on the real project, Finance reading the same day | **Blocked** until a staging database exists (D1) |

Next re-prompt, in one sentence: "Staging Supabase is ready, credentials are in `.env.staging`; run the day script 06 steps 1–45 for Bacoor."
