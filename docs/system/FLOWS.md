# The shop day, step by step

How a car moves through Hakum Auto Care, who does each step, what changes in the database, who is told, and which test proves it. Written from the code (Dec 2026). When a step changes, update this page and its test together. Every scenario, including the edge cases and the ones still open, is listed with its state in [SCENARIOS.md](SCENARIOS.md).

**Legend for "Proven by":** `mock` = `e2e/mock/whole-system.spec.js` (scripted backend, every run, all devices) · `live` = `e2e/live/daily-operation.spec.js` (real system, run before release) · `unit` = `tests/*.test.js`.

## 1. Opening the shop

| Step | Who | Screen → action | Database | Proven by |
|---|---|---|---|---|
| Clock in | Crew, Detailer, Team Lead | Time clock → Clock in (phone location must be within the branch geofence, 30 m at Bacoor/Batangas) | `staff_attendance` row for today | mock: clock-in inside / 1.7 km away / spoofed location |
| Branch ready | Branch Admin | POS → Today | reads only | mock: POS navigation |

Dasmariñas and Imus have **no map coordinates yet**, so geofenced clock-in there cannot work until the branch's location is set (Owner → Branches).

## 2. A car arrives (Team Lead)

| Step | Screen → action | Status | Customer is told | Proven by |
|---|---|---|---|---|
| Add the car | New car → plate → *Existing customer found* (or a new record) → service(s) and price → Review → **Create Queue Ticket** → the new ticket opens (D-044) | `waiting` | 1 SMS (rotating line), sent in the background so the screen never waits (D-042); in-app + push only if the customer has a login (D-045). Only if the car is on a customer's account: the intake form has no phone field | mock: intake validation + creates exactly one ticket · live: Bacoor and Batangas, SMS log + inbox + TV |
| Car shows up | Shop TV `/queue/<branch>/tv`, customer queue page | — | — | mock: TV page · live: TV lists the plate |
| Start washing | Open the car → tick clocked-in crew → **Assign crew and start service** | `in_progress` | 1 SMS + in-app + push | mock: crew required, then start |
| Final check | **Move to final check** | `final_checking` | 1 SMS + in-app + push | mock |
| Failed QA | car card → **Mark Redo** → reason → **Start final check** again | `redo` → `final_checking` | nothing about the redo itself (silent by design) | mock: redo with reason, back to final check, no redo message · unit |
| Ready to pay | **Send to payment** (Team Lead only, D-031) | `for_payment` | 1 SMS + in-app + push | mock |
| Cancel | Team Lead: **More actions → Cancel ticket** → preset or *Others* + reason (any open status; never deleted) | `cancelled` + reason | **nothing** (D-037, owner decision) | live: tagged cancel at both branches |

**Two ways a car gets on file, and how they meet.** (1) The Team Lead types a plate seen for the first time: the car is saved **with no owner** (the intake form has no phone field) and the Branch Admin saves the customer at POS. (2) The customer adds it in **My garage**, or signs up with it. Either way the next intake finds it by plate (*Existing customer found*) and the ticket is saved on that customer. A customer can add in My garage a car the Team Lead saved with no owner: it becomes theirs (D-058, fixed 24 Dec); earlier walk-in visits of that car are not credited to them (I14, owner). Signing up with a phone the Branch Admin saved keeps the same customer, so their cars and their phone's walk-in tickets come with them. Proven by: mock *finds a car the customer added in their garage* · `tests/garageAddVehicle.test.js` · `tests/customerAccountLifecycle.test.js`.

Crew can only be assigned once they have **clocked in today**. That is why the live journey stops before washing: clocking in a test crew would put a real attendance day into payroll.

## 3. Payment (Branch Admin, POS)

| Step | Screen → action | Database | Proven by |
|---|---|---|---|
| Open the waiting car | POS → the ticket waiting to pay | reads `bookings` in `for_payment` | mock |
| Add-ons | add a service / package to the same ticket | sale lines | mock: one ticket, both add-ons |
| Take payment | Cash (cash received is validated), GCash, or split | `complete_pos_sale` → `sales` paid + lines; ticket `completed`; customer told | mock: cash validation + completed sale |
| Undo a wrong sale | POS → Today’s sales → "Ask to void" (Branch Admin, reason) → Finance → Approvals → "Approve void" (Owner or assistant owner); an approver can "Void sale" directly | `request_sale_void` / `decide_sale_void` → sale `voided`, stock, points, stamps, vouchers back, car back to For payment, audit | mock + live rolled-back proof (D-036) |

The live journey does not take payment yet. Once the Void sale migration is applied, a live test sale can be voided back out of the books, but taking one still needs your yes.

## 4. End of day

| Step | Who | Screen → action | Proven by |
|---|---|---|---|
| Daily Sheet | Branch Admin | POS → Daily Sheet: sales roll up by channel (cash / GCash / split parts), expenses, counted cash → **Submit** | mock: six sales add up to the peso (net, cash left, GCash left, profit) |
| Review | Owner, or Assistant Super Admin with finance | **Approve** (posts paid expenses once) or **Return** | mock: approve and return; ASA cannot approve their own sheet; Branch Admin has no review inbox |
| Finance | Owner, ASA (finance), Investor (read-only, own branch) | Home, Sales, Reports, Profit & loss, Daily sheets | mock: all five tabs show the same day to the peso |

## 5. Pay

| Step | Who | Proven by |
|---|---|---|
| Wash pool | 35 % of car-wash **line totals** shared by the crew on the car (discounts do not reduce it, D-028) | unit: `tests/fullDaySimulation.test.js` |
| Daily pay (crew, Team Lead, detailer) | The Branch Admin types each salary line on the Daily Sheet (suggested from attendance and the wash pool; a Team Lead's daily rate). Each person sees it on **My pay**: *waiting* once the sheet is submitted, *paid* once approved; draft and returned sheets are hidden; a changed amount shows the suggestion and reason (D-057, fixed 24 Dec) | unit: `tests/myDayPay.test.js`, `tests/fullDaySimulation.test.js` Day sim 5 (the same day's sheet reaches each person; totals equal the sheet's salaries) · mock: crew dock → My pay, TL → My pay |
| Payslips (monthly staff), advances | Owner / Finance; staff see their own | page walk (screens open for the right roles) · payroll journey: to do |

## 6. Who is told, and how it is checked

Every customer message goes through `/api/notify-booking` (`server/notifyBooking.mjs`) and is logged in **`sms_events`** (one row per attempt, BusyBee's answer in `provider_response`) and **`user_notifications`** (the bell; push uses the same row). Rules (muted, opted out, walk-in without a phone, merch tickets …) are in `docs/qa/CUSTOMER-NOTIFICATIONS.md`. The live journey asserts **exactly one SMS row, status `sent`, and one inbox row** per status it triggers.

## 6b. Paint-maintenance reminders

| Step | Who / when | What happens | Proven by |
|---|---|---|---|
| Enrolled | a paid paint-protection service (`server/paintMaintenanceSchedule.mjs`) | a `vehicle_maintenance_schedules` row with the next due date, never twice | `tests/maintenanceLifecycle.test.js` |
| Reminded | daily job `/api/notifications?operation=maintenance-reminders` (Vercel cron, or Owner → Notifications → Run) for cars due within 30 days, at most every 30 days | in-app notice + push to the customer's account; **one SMS when those reach no one** (D-041). Marked reminded **only if it reached them** (D-040) | `tests/maintenanceReminderDelivery.test.js` |
| By hand | Detailing board → Maintenance → **Notify client** (overdue / due soon) | same as above for one car; says why when it could not | unit (delivery rule) |
| Customer arrives | **Arrive** on the schedule (Team Lead, Branch Admin, Ops Lead, ASA, Owner) | one waiting Paint Maintenance ticket priced by car size; refused if already on the board, another branch, or no phone / make-model | `tests/maintenanceArrival.test.js` (real handler, fake database) |
| Visit released | the maintenance ticket is completed | the **same** schedule restarts: next due +6 months (or the shop's interval), coating date kept, ready for the next reminder | `tests/maintenanceLifecycle.test.js` (the whole loop) |

**Live, 24 Dec** (`e2e/live/maintenance-visit.spec.js`, owner's car, Bacoor): Arrive on the screen, then in progress and final check through the server's status endpoint with the Team Lead's sign-in (the screen would first ask for clocked-in crew), then the Owner cancels on screen. Four SMS reached the owner's number (waiting, in progress, final check, cancelled); no sale; the schedule kept its due date. A Team Lead cannot cancel a detailing booking on screen (D-060).

Not run by hand live: the daily job reminds **every** due customer (15 on 24 Dec), not only the owner's car. The owner's car NCA2943 is enrolled at Bacoor, due 15 Apr 2027.

## 7. What the live journey deliberately does not do

| Not done live | Why | Covered instead by |
|---|---|---|
| Washing, final check, send to payment | needs a clocked-in crew → real attendance → payroll | mock lifecycle test |
| Payment and Daily Sheet | no void/refund (D-036) → a test sale would stay in the real books; today's sheet is the Branch Admin's real cash count | mock POS + Daily Sheet + Finance tests |
| Dasmariñas / Imus day | not trading; no map location for clock-in | access and page walks for their QA accounts |

## One real paid visit (24 Dec, owner's go-ahead)

`e2e/live/full-visit.spec.js`, Bacoor, the owner's test car. Each role uses its own sign-in.

1. **Branch Admin, Register → Override.** Crew One is clocked in, saved as source `admin` with who marked it. A Team Lead cannot override; the old "Mark present" screen is unreachable (D-065).
2. **Team Lead.** Queues the car on Premium Car Wash (₱250), ticks Crew One, starts the wash, runs the final check and sends it to payment.
3. **Branch Admin, POS.** Takes exactly ₱250 cash. Result: one paid sale whose lines add up, the hand-off closed, the visit completed, and one loyalty stamp (0 → 1).
4. **Customer texts.** Five texts, each `sent` by BusyBee: queued, started, final check, ready to pay, done.
5. **Daily Sheet (opened, never saved).** Gross ₱250 cash and Crew One suggested ₱87.50 (35% wash pool). Salaries ₱87.50, net profit ₱162.50, cash left ₱162.50.
6. **Branch Admin marks Crew One absent.** The pay line goes away.

Guards:
- It refuses to run when Bacoor has real activity that day (another clock-in, or a sale not on the test car).
- A re-run never sells again; it only re-checks the paid visit.

Two bugs only a real run could show were fixed and proven live: D-063 (an old ticket kept the crew busy) and D-064 (the device clock blocked Send to payment).

What stays in the books: the ₱250 sale on Bacoor's 24 Dec (no void, D-036) and your +1 stamp. Crew One's day is marked absent, so no pay is due.

## A whole day, customer to Finance (31 Dec 2026, owner's go-ahead)

`e2e/live/full-day.spec.js` runs one shop day on the real system at **Batangas** (open, but never a real sale or a real Daily Sheet). Dasmariñas was tried first: the database refuses a sale at a branch that is not active ("Invalid branch"), so it cannot sell until the Owner turns it on (D-121 makes the screen say so in plain words).

1. **Crew** taps Clock in on the phone path (`geo_clock_in`): a fix 89 m away is refused by the 20 m or 30 m geofence; one 7 m away is accepted as source `geo`; tapping twice keeps one row.
2. **Team Lead** queues the owner's car, assigns the clocked-in crew, washes, sends it to payment.
3. **Branch Admin** takes exact cash at POS: one paid sale, one stamp, five texts to the owner's number.
4. **Branch Admin** fills the Daily Sheet (cash counted = cash left) and submits it; the crew pay line is on it.
5. **Owner** approves it in Finance: the crew pay posts to the books.
6. **Everything reflects:** the sales summary and profit and loss in the database equal the sale and the posted pay to the peso; the five Finance tabs open and show the sale; the crew's My pay shows the exact amount as paid; the Investor sees it read-only; ten admin pages (dashboard, bookings, customers, attendance, employees, KPI, reports, notifications, audit, POS today) open with no error; the audit trail has the day's events.
7. **Clean-up through the app:** the Owner reopens the sheet (posted lines voided, the sheet returns to *returned*), the Branch Admin asks and the Owner approves the sale void (stamp back), the car is returned and cancelled, the crew is marked absent. Nothing is deleted. A returned sheet marked `[E2E]` stays as the audit trail and the next run accepts it. Then run `node scripts/clean-test-day.mjs`: it removes the QA crew's pay line and ranking rows (`npm run ready` fails its QA check, F06, until you do).

`E2E_RACE=1` makes step 3 four simultaneous Charge taps on one ticket: one sale, three refused. Each run texts the owner five times and makes one ₱250 sale that is voided, so run it when it is needed, not on a loop.
