# What the customer is told, and how it is tested

Scope: the customer side of a shop day. SMS goes out through BusyBee, the in-app inbox is the
`user_notifications` table, push is Web Push. Staff notifications are covered here only where they
share the same trigger. Policy (CLAUDE.md): outbound customer reminders and status only, no inbound
replies, no owner daily SMS.

## 1. When the customer is contacted

| Moment | Who triggers it | Status sent | SMS | Inbox + push | Customer lands on |
|---|---|---|---|---|---|
| Ticket opened | Team Lead (queue intake) | `waiting` | 1 of 20 rotating lines | yes, if they have an account | `/account/queue` |
| Wash starts | Team Lead | `in_progress` | rotating line | yes | `/account/queue` |
| Final check | Team Lead | `final_checking` | rotating line | yes | `/account/queue` |
| Ready to pay | Team Lead (`send_queue_ticket_to_payment`) | `for_payment` | rotating line | yes | `/account/queue` |
| Paid | POS, after the sale is saved | `completed` | rotating line | yes | `/account` |
| Booked online / confirmed / cancelled | booking flow, Sales, Branch Admin | `pending`, `confirmed`, `cancelled` | fixed sentence | yes | `/account` or `/book` |
| Progress photos added | staff | `photos_ready` | fixed sentence | yes | `/account` |
| Failed QA, redo pass | Team Lead | `redo` | **silent, nothing sent** | **silent** (staff silent too) | — |

Every call goes through `/api/notify-booking` → `notifyBookingStatus` (`server/notifyBooking.mjs`).
Allowed callers: Branch Admin, Owner, Assistant Super Admin, Team Lead, Sales, Operations Lead.

## 2. The rules that decide what is sent

| Condition | SMS | Inbox + push | Staff notice |
|---|---|---|---|
| Customer has account + phone, nothing muted | sent | sent | sent |
| Walk-in with a phone, no account | sent | none (no user to write to) | sent |
| Walk-in, no phone, no account | none | none | sent |
| Customer muted SMS (`notify_sms=false`) | none, logged `muted` | sent | sent |
| Customer muted push (`notify_push=false`) | sent | none | sent |
| Customer muted both, or account disabled | none | none | **sent** (fixed, was silenced) |
| Account `sms_opt_in=false` (STOP) | none, logged `opted_out` | sent | sent |
| Owner switched SMS off (Notifications settings) | none, logged `disabled` | sent | sent |
| Merch / product / voucher ticket | none, `skipped` | sent | sent |
| Status SMS switched off per status in settings | none, `skipped` | sent | sent |
| Template disabled in settings | nothing for that status | nothing | per its own template |
| BusyBee fails (unauthorized IP, HTTP 500, timeout) | logged `failed`, never thrown | still sent | still sent |
| Customer device unreachable | n/a | inbox row is there; push counted `failed` | sent |

SMS is always sent as plain ASCII (`toSmsSafeText`): `…` `—` `–` curly quotes and `₱` are mapped to
`...` `-` `'` `"` `PHP `. One segment is 160 characters.

## 3. How it is tested (all local, nothing is sent)

| Layer | File | What it proves |
|---|---|---|
| Real server code against a fake Supabase + fake BusyBee on 127.0.0.1 | `tests/customerNotificationsFlow.test.js` (+ `tests/helpers/fakeBackend.js`) | 28 checks: every status, number formatting, inbox rows and landing URL, push attempt, staff recipients by branch, every mute / opt-out / switch row of the table above, provider failures |
| Copy | `tests/customerSmsContent.test.js` | all 100 rotating lines × long / short / walk-in names stay GSM-7 and one segment; fixed sentences too; stock templates are ASCII after mapping |
| Customer screen | `system-playwright/specs/whole-system.spec.js` › "customer is told about the car" | bell badge shows 2 unread, every alert is readable and **on top** (not covered by the visit card), desktop and phone, screenshots in `e2e-evidence/customer-notifications/` |
| Customer tracker | same file › "customer follows the car" | Queued → Washing → Payment → Completed on the visit page |

The fake backend refuses to run against anything but 127.0.0.1, uses invented numbers (0917 000 000x)
and keeps every write in memory. Add a case by calling `notifyBookingStatus(booking(...), status)`
and reading `fake.state.sms`, `fake.table('user_notifications')`, `fake.table('sms_events')`.

## 4. What is NOT proven (live only)

- That BusyBee accepts the sender id and that the carrier delivers. Known blocker in code comments: error 11 (egress IP not whitelisted).
- That a real phone shows a push, and what an iPhone does in the background (needs real devices).
- That the database trigger / RPC chain that raises these statuses behaves the same live (needs a staging project).
- SMS is not de-duplicated: two calls for one status send two texts (D-041).
- The "completed" text and the paint-maintenance reminder start from the POS browser after the sale saves (D-042).
- On the queue page a failed customer notice is silent for the Team Lead; the only trace is the `sms_events` log (D-043).
