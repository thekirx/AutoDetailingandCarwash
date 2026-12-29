# Who is told what, for every status (live check 28 Dec 2026)

The rules for the customer (muted, opted out, merch, walk-in without a phone) are in
`docs/qa/CUSTOMER-NOTIFICATIONS.md`. This page is the **whole matrix**: for each booking status, the customer's text,
the customer's app notice, the staff bell and push, and the counter voice. It was built from the **live** settings,
templates and staff list (read-only), then proven on the real system by `e2e/live/status-notices.spec.js`.

Diagram: [status-notices.workflow.html](../architecture/status-notices.workflow.html) (Archify, checked 28 Dec).

## 1. Live settings (28 Dec 2026)

| Switch | Value | Where it is set |
|---|---|---|
| SMS master switch (`app_settings.sms_notifications`) | on | Owner → Notifications |
| SMS enabled (`notification_settings.sms_enabled`) | on, sender **HAKUM** | Owner → Notifications |
| Text per status (`sms_statuses`) | on for all 9: pending, confirmed, waiting, in progress, final checking, for payment, completed, cancelled, photos ready | Owner → Notifications |
| Text per kind (`sms_scopes`) | car wash and services, packages, detailing: on | Owner → Notifications |
| Push | on (server keys set on Vercel: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) | Owner → Notifications |

## 2. What each status sends

Car wash ticket (Premium Car Wash) and detailing ticket (Ultimate Ceramic Coating), both at Bacoor. Queue statuses
pick one line from a pool of friendly lines (so the wording varies); bookings use the templates.

| Status | Customer text (example) | Customer app notice → page | Staff bell title | Staff told (Bacoor) |
|---|---|---|---|---|
| pending (booking made) | "Hakum: We got your Premium Car Wash for ABC1234 at Bacoor. We will confirm soon." Detailing: the long "Thank you for choosing Hakum Auto Care … tentatively on …" text | Booking received → `/account` | New booking | Owner, 3 assistant owners, Ops Lead, 2 Branch Admins, 3 Team Leads; **+ detailer for detailing** |
| confirmed | "… CONFIRMED for ABC1234 at Bacoor. See you!" / detailing: "scheduled and confirmed for <date>" | Booking confirmed → `/account` | Booking confirmed | same |
| waiting (queued) | "Good day, <name>! Your ABC1234 is next in line…" (pool) | In the queue → `/account/queue` | New queue ticket | Branch Admins, Team Leads, Ops Lead, detailer on detailing; **not the Owner or assistant owners** (B-003, 28 Dec) |
| in progress | "Hi <name>! We've begun on your ABC1234…" (pool) | Service in progress → `/account/queue` | In progress | Branch Admins, Team Leads, Ops Lead, detailer on detailing; **not the Owner or assistant owners** (B-003, 28 Dec) |
| final checking | "Last step! We're inspecting every corner…" (pool) | Final checking → `/account/queue` | Final checking | Branch Admins, Team Leads, Ops Lead, detailer on detailing; **not the Owner or assistant owners** (B-003, 28 Dec) |
| for payment | "Hi <name>! Your vehicle is ready! Kindly drop by the cashier…" (pool) | Ready for payment → `/account/queue` | Ready for payment → POS | same; **and the counter voice** (section 3) |
| completed (paid) | "It was great taking care of your car, <name>…" (pool) | Service complete → `/account` | Visit completed | Branch Admins, Team Leads, Ops Lead, detailer on detailing; **not the Owner or assistant owners** (B-003, 28 Dec); the paint-protection schedule starts or restarts |
| cancelled | "Hakum: Your Premium Car Wash at Bacoor was cancelled. Rebook anytime." | Booking cancelled → `/account` | Booking cancelled | same |
| redo | nothing (a redo is internal) | nothing | nothing | nothing |

Crew members are not told about every car. They get **"New car assigned"** for their own car only, landing on
`/operations/my-tasks`. Marketing, Customer Rep (sales), Video and Investor accounts get no floor bells. The Ops Lead
hears about every branch; Branch Admins, Team Leads and detailers hear about their own branch only. Since 28 Dec
(B-003) the Owner and assistant owners hear **money and exceptions only**: new and cancelled bookings, ready for
payment, sheets, void asks, inquiries and complaints, not every wash step (300 alerts for 12 bookings, 4 of 2,597 ever
opened). The table's rows for the first three floor steps and completed show it. Each person's bell opens the first page their role may open (`pickNotifyUrl`, the same `allowRoute`
check the menu uses), so nobody is sent to a page they cannot open.

**App notices and push reach only people with a login.** Most customers were added at the counter and have none
(D-045), so they get texts only. The bell row is always written for staff; **push** goes only to devices whose
owner turned alerts on. On 28 Dec, push was on for **3 of the Owner's devices and 2 customers' devices, and no other
staff phone**. Each staff member turns it on from their own menu (the alerts switch), once per phone.

## 3. The counter voice (ready for payment)

When a car reaches **for payment**, the POS screen with the announcer switched on (POS → announcer, per device,
`hakum.pos.announcer`) plays a chime, then says:

> "<make> <model>, plate <letters and digits spelled out>, is ready for payment."

for example "Toyota Vios, plate N B C, 4 8 2 1, is ready for payment." (`buildPaymentAnnouncement`). It first asks
`/api/pos-announce` for the AI voice clip (waits 4.5 s); if that is not available (no credit, slow) it uses the
browser's voice, preferring a Philippine English female voice (Edge's "Rosa"). Other statuses are silent.

## 4. Live proof

`E2E_JOURNEY=1` + `e2e/live/status-notices.spec.js` on the owner's car at Bacoor, reversible (no sale, no crew
clock-in; the ticket is returned from POS and cancelled):

Run 4, 28 Dec 08:49, build hakumauto-8gnd4omo6: **5 of 5 passed** (2.2 min). Report and screenshots:
`C:\Users\jcuad\hakum-test-gallery\2026-12-28-vercel\journeys\E2E-202612280849-notices*` (outside git).

| Ticket · status | Text (status `sent`, owner's number) | Staff bells (people · by role) |
|---|---|---|
| car wash · waiting | "…your <plate> is next in our service line." | 10 · Owner 1, assistant owners 3, Ops Lead 1, Branch Admins 2, Team Leads 3 |
| car wash · in progress | "…in the bay and getting the full Hakum treatment." | 10 · same |
| car wash · final checking | "Almost ready! …" and again after Return to Queue | 10 · same (twice: Return to Queue sends the car back to final check) |
| car wash · for payment | "Ready when you are! Just a quick stop at the cashier…" | 10 · same, each opening POS |
| car wash · cancelled by the TL | nothing, by decision D-037 (recorded in the audit log) | nothing |
| detailing · waiting | "…your Toyota Vios is on our list…" | 11 · same **+ the Bacoor detailer** |
| detailing · in progress | "…your Toyota Vios is in good hands…" | 11 |
| detailing · final checking | "Wrapping things up with one last careful look…" | 11 |
| detailing · cancelled by the TL (D-060) | "Hakum: Your Ceramic Paint Maintenance at Bacoor was cancelled. Rebook anytime." | 11 |

- **RBAC:** every bell matched `planStaffRecipients` exactly; every link passed `allowRoute` for that person; branch
  roles were all Bacoor; crew, marketing, customer rep, video, investor and the customer got none.
- **Counter voice:** the Branch Admin's POS, announcer on, said **"Plate D B, 4 1 3 5, is ready for payment."** in the
  browser voice. That car has no make or model on file, so the script starts at the plate. The AI clip was not used
  (`/api/pos-announce` answered "not available"). Runs 1–3 heard nothing: D-110, then D-111.
- **Customer app notice:** none, because this customer record has no login (D-045). Texts only.
- **Speed:** each status tap took 9–13 s before D-113. **Run 5 (09:31, build hakumauto-f059c5w7e, D-112 + D-113 live): 5 of 5
  passed again**, same bells and texts, the counter spoke again, and taps took 5.8–6.2 s (first tap and for payment ~10 s).
- **BusyBee delivery reports (`scripts/sms-delivery-audit.mjs 2026-12-28`):** 29 texts today, 0 failed, 1 confirmed by
  the network, 28 stamped DELIVRD the same second they were sent (not a real network report, D-070).

**Run 6, the paid visit and void (28 Dec 19:27 Manila, E2E-202612281127, build hakumauto-9n0bmhyui,
`e2e/live/full-visit.spec.js`, with the owner's yes):** 10 of 11 passed; the 11th only expected the old D-066
"twilio" row, which is gone since 27 Dec (the check now expects none). Run 6a, an hour earlier, stopped before any
write: the Attendance register showed a week after "daily" was pressed (D-114, fixed and deployed before run 6).

- **Texts, all `sent` through BusyBee to the owner's number:** queued, final check, in progress (logged 1 s after
  final check: D-115, now fixed), ready to pay, **done ("Thank you, Malcolm, for your trust and patience. Drive
  safe…")**, then "one last look" again after Return to Queue (D-116, kept).
- **Staff bells:** every status matched `planStaffRecipients` for Bacoor; Crew One got "New car assigned".
- **Counter voice:** the AI clip played this time (`/api/pos-announce` answered 200 audio/mpeg) for the script
  "Plate D B, 4 1 3 5, is ready for payment."
- **Money:** ₱250 cash sale, one stamp, today's Daily Sheet suggested Crew One's pay and saved nothing.
- **Void:** the Branch Admin asked with a reason; the bell reached the Owner and the 3 assistant owners; the Owner
  approved; the Branch Admin was told. Sale voided, stamp taken back (1 → 2 → 1), the car back at For payment.
- **Clean-up, checked in the database afterwards:** ticket cancelled, Crew One absent, nothing paid at Bacoor today,
  no Daily Sheet saved.

Fixed on the way: D-109 (void requests now push), D-110 (re-added channels), D-111 (unpublished tables refused
whole channels), D-112 (POS channel churn), D-113 (status taps waited on the text), D-114 (a late load replaced
the chosen period), D-115 (two quick taps texted out of order).

Live updates (B-005, done 28 Dec evening): sales, expenses, form answers and planner cards are now published for
Realtime, so POS today's sales, the Owner floor board, the forms results board, My tasks and the planner update without
a reload. Live probe on hakumauto-quoyioad5: every one of those channels answered "Subscribed to PostgreSQL" for the
Owner, the Bacoor Branch Admin and Crew One. RLS still decides who hears each change.

## 5. What is not proven by a test

- **That the text reached the phone.** `sent` means BrandTxt accepted it. December delivery reports are stamped the
  same second as the submit, and the owner received nothing after 23 Nov (D-070). Only the owner's handset can prove it.
- **completed (done) text live:** proven in run 6 (28 Dec). Each further paid visit needs the owner's yes.
- **D-115 order live:** proven by unit tests; the next paid visit shows it on the real queue.
- **pending / confirmed live** need a real booking; covered by unit tests and the 24 Dec booking journey.
- **Push on a real phone** for staff: no staff phone has alerts on yet.

## Run 7 (29 Dec, after the B-003 deploy)
Live journey on the deployed Vercel link (build `hakumauto-gjpfjzc4x`), owner's car DB4135 at Bacoor, 5 of 5 checks. Bells now: **waiting** and **in progress**: 6 people (Ops Lead, 2 Branch Admins, 3 Team Leads), **no Owner or assistant owner**; **final checking** the same people; **ready for payment**: 10 people, including the Owner and the 3 assistant owners (money). Detailing: the same plus the detailer. Counter voice: "Plate D B, 4 1 3 5, is ready for payment." (AI clip, 200 audio/mpeg). Cancelling stays silent by decision (D-037). BusyBee accepted every text for the owner's number; **handset arrival is not proven by this** (D-070): the owner confirms on the phone.
