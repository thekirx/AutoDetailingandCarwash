# BrandTxt: how Hakum Auto Care uses the API, and why (copy/paste email)

**Status:** ready to send (30 Dec 2026). The owner already sent the delivery-problem email (D-070); this one is the second, so BrandTxt knows what the account is for and can judge the problem (and any filtering) with the full picture. Send in the same thread.

**To:** BrandTxt Support · **Subject:** HAKUM: how we use the API, and what we send (for your review)

```
Hi BrandTxt team,

Following our report about messages marked DELIVRD but not received, here is a full picture of how
Hakum Auto Care uses your API and why, so you can check our account and sender ID against it.

WHO WE ARE
Hakum Auto Care is a car wash and auto detailing shop with branches in Cavite and Batangas, Philippines.
Account: HAKUM. Sender ID: HAKUM (active and approved).
Our customers book and track their car in our own app (hakumautocare.com). An SMS is how we reach a
customer who is waiting at the shop, or who has not opened the app.

WHAT WE SEND (outbound only, transactional)
We only send a text because of something that happened to that customer's own car or booking:
  1. Queue status of the car they dropped off: waiting, being washed or detailed, final check,
     ready for payment. One short sentence each, a few per visit.
  2. Booking messages: received and confirmed.
  3. Account welcome, once, when a customer creates their app account.
  4. Service reminders for the customer's own car (for example a maintenance visit coming due).
  5. A birthday greeting to a customer, at most once a year.
We do NOT send promotions or bulk marketing blasts, we do NOT buy or import number lists, we do NOT
send one-time passwords by SMS, and we do NOT receive replies (no inbound SMS, no keyword service).

WHO RECEIVES IT
Only people who gave us their number themselves: at booking, at the counter, or in their app account.
Each customer can switch SMS off in their app profile; we then stop. Staff cannot message a number that
is not attached to a real customer or booking.

HOW MUCH
Small. Since July 2026 about 310 messages to about 11 customers (a handful per day at most), plus a few
test messages to the owner's own number. Messages are one segment, in English, no links.

WHICH API CALLS, FROM WHERE
All calls are made server to server from our application on Vercel (Seoul region), never from a browser.
The key and client id are server-side secrets and are not in the app code or the website.
  GET  /api/v2/Balance          to show the remaining balance to the owner and warn when low
  POST /api/v2/SendSMS          one message per call, to one number (63XXXXXXXXXX), sender HAKUM
  GET  /api/v2/MessageStatus    to read the delivery report for a message we sent
We checked the sender ID status in your dashboard by hand. We store the MessageId and the result of every message, and we check the report so the owner is told
when messages are not really reaching handsets.

WHAT WE HOPE YOU CAN CHECK
  1. Is sender ID HAKUM still registered with every Philippine network (Globe, Smart, DITO, and their
     sub-brands)? Any change after 3 December?
  2. Are our messages routed on a transactional route, and could a content or sender filter be holding
     them while still returning DELIVRD?
  3. For the example MessageIds in our first email, what did the network actually answer? Our reports
     show DoneDate equal to SubmitDate to the second since 18 December, while earlier reports showed a
     later network time.
  4. Is there anything in how we use the API that you want us to change (rate, format, sender, content)?

We are happy to send more MessageIds or adjust anything on our side.

Thank you,
Malcolm Joaquin Cuady (Joax)
Hakum Auto Care
jcuady@gmail.com
```

**Facts behind each line (so the email stays true):** endpoints from `server/busybee.mjs` (the app does not call SenderId; that check was done by hand and by `scripts/`); text kinds from `server/notifyBooking.mjs`, `server/lifecycleSms.mjs` and `src/lib/queueStatusSmsTemplates.js`; opt-out is `customers.notify_sms` and `user_metadata.sms_opt_in`; volumes from `sms_events` (provider busybee) on 30 Dec 2026; policy "customer reminders and status only, no inbound, no owner daily SMS" is in CLAUDE.md. Re-check the numbers with `node --env-file=.env scripts/sms-delivery-audit.mjs 2026-07-01` before resending later.
