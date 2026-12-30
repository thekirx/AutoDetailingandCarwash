# BrandTxt (BusyBee) — whitelist follow-up (copy/paste email)

## 24 Dec 2026: texts accepted, charged and reported DELIVRD, but not received (send this first)

**Status:** sent by the owner on 30 Dec 2026, waiting for BrandTxt. Second email (API use and purpose): `brandtxt-api-use-and-purpose.md`. Defect D-070. Check any time with `node --env-file=.env scripts/sms-delivery-audit.mjs 2026-11-01` (read-only).

**Evidence (from BrandTxt's own MessageStatus):**
- Up to 3 Dec 2026: 5 of 5 texts confirmed by the network (DoneDate later than SubmitDate, rounded to the minute). The owner received them.
- From 18 Dec 2026: 0 of 28 confirmed. 1 FAILED; 27 DELIVRD with DoneDate equal to SubmitDate to the second. The owner received none, including a plain handset check on 24 Dec 21:10 (credits went 715.80 → 715.35, so it was charged).
- Sender ID HAKUM: active, approved (Dec 20, 2024), per `GET /api/v2/SenderId`. IP whitelist no longer applies (Balance and SendSMS succeed).
- `/api/v3/SendSMS` accepts but MessageStatus answers ErrorCode 37 "Report Not Found".

**To:** BrandTxt Support (same thread as before) · **Subject:** HAKUM: messages marked DELIVRD but not received since 18 Dec

```
Hi BrandTxt team,

Since about 18 December, SMS from our HAKUM sender are accepted (ErrorCode 0), charged, and
MessageStatus reports DELIVRD, but the handset never receives them. Before 3 December the same
number received our messages normally.

The December reports show DoneDate exactly equal to SubmitDate, while our November reports show
a later network time. Could you check where these messages stop (gateway or telco), and whether the
HAKUM sender ID is still registered with all Philippine networks?

Example MessageIds (all to our test handset, all "DELIVRD", none received):
  a95d02d1-f61d-4227-a366-e8cb1c1eb3a0   (24 Dec 17:57)
  5b2956b8-8c58-41f1-8d21-6cefe439a96f   (24 Dec 17:57)
  16a8e60c-9994-4d87-8ddc-43ab31905ef1   (24 Dec 17:56)
  2695acac-9563-4be2-8de9-7e4e0cd52c39   (24 Dec 21:10, handset check)
Failed on 18 Dec: see our account log for 18 Dec 17:52.
v3 send with no report: 72a5fa7a-4017-4d04-a550-d6668d3fe108

Thank you,
Hakum Auto Care
```

---

**Permanent rule:** BrandTxt rejects API calls unless the **HTTP caller egress IP** is on their whitelist (ErrorCode **11**). There is **no** app-side bypass. Dexter confirmed **180.190.249.189** was whitelisted 2026-08-31; office egress has since drifted — fresh probe 2026-09-24: **180.191.244.237** → ErrorCode 11.

**Thread history (keep in same Gmail reply chain to Dexter):**
- You (Malcolm / Joax) → Dexter, Fri Aug 28 — asked whitelist `180.190.249.189` + noted Vercel production
- Dexter → you, Mon Aug 31 — “successfully whitelisted … 180.190.249.189 under the HAKUM account”

---

## Follow-up email — reply to Dexter (same thread)

**Send now:** paste [`brandtxt-dexter-followup.txt`](./brandtxt-dexter-followup.txt) into the existing Gmail thread (Aug 28 / Aug 31) from `jcuady@gmail.com`. Tracker: [`ADMIN-DAILY-OPS-TRACKER.md`](./ADMIN-DAILY-OPS-TRACKER.md).

**To:** Dexter / BrandTxt Support Team (reply in the existing thread)  
**From:** Malcolm Joaquin Cuady \<jcuady@gmail.com\>  
**Subject:** Re: (keep their thread subject) — IP update HAKUM — 180.191.244.237 + Vercel Static IPs

```
Hi Dexter,

Thank you again for whitelisting 180.190.249.189 under the HAKUM account on Aug 31.

Our office/dev outbound IP has changed (Globe Telecom — Bacoor area). From the same integration machine, api.ipify.org and our BrandTxt Balance/SendSMS calls now show:

  Current egress IP: 180.191.244.237

Balance and SendSMS both return ErrorCode 11 (Unauthorized IP address) from this IP.

Please whitelist 180.191.244.237 under HAKUM (Sender ID: HAKUM) so we can resume testing.

You may keep or remove 180.190.249.189 — it is no longer our live office egress. We only need 180.191.244.237 active for development right now.

Still using:
- https://app.brandtxt.io
- POST/GET /api/v2/Balance
- POST /api/v2/SendSMS
- Mobile format: 63XXXXXXXXXX (no leading 0)

### SMS use cases (updated)
Outbound only — we do not receive replies or run an SMS inbox:
- Queue / detailing booking status updates to customers
- Staff-initiated CRM / marketing / reminder broadcasts to customers

Note: we are no longer sending an owner daily sales summary by SMS after end-of-shift. That path stays in-app (web push) for our team.

### Production (Vercel + custom domain)
Our live app will run on Vercel serverless with a custom domain. Default Vercel outbound IPs are not fixed, so API-key auth alone cannot replace IP whitelisting on our side.

We will enable Vercel Static IPs (fixed egress) on the Hakum project and reply in this thread with those IP addresses once provisioned — same HAKUM account / Sender ID. Please confirm you can add those production IPs when we send them.

Please confirm once 180.191.244.237 is whitelisted. We will retest SendSMS immediately and report results.

Thanks,
Malcolm Joaquin Cuady (Joax)
Hakum Auto Care
jcuady@gmail.com
```

---

## After Dexter confirms

```bash
node scripts/check-busybee-egress.mjs
SEND_TEST_SMS=1 TEST_SMS_PHONE=09625294043 node scripts/check-busybee-egress.mjs
```

Expect `ok: true`, a MessageId, then handset DLR `DELIVRD`. If ErrorCode 11 again, office IP drifted — re-check and reply with the new IP.

---

## Vercel production — permanent setup (no bypass)

1. Hakum Vercel project → **Settings → Networking → Static IPs** ([docs](https://vercel.com/docs/networking/static-ips/getting-started)).
2. Copy assigned egress IP pair(s); reply to Dexter with the second template below.
3. Server env only: `BUSYBEE_API_BASE_URL`, `BUSYBEE_API_KEY`, `BUSYBEE_CLIENT_ID`, `BUSYBEE_SENDER_ID=HAKUM`. Do **not** set `ENABLE_OWNER_SMS` in production.
4. Redeploy; prove one customer reminder from the custom domain.

---

## Second follow-up (after Static IPs are assigned)

**Subject:** Re: … — additional whitelist IPs — HAKUM Vercel Static egress

```
Hi Dexter,

Following up on HAKUM (Sender ID: HAKUM).

Please also whitelist these Vercel Static egress IPs for production + preview
(custom domain on Vercel), same account:

  [IP 1]
  [IP 2]
  [add more if multiple regions]

Office/dev remains: 180.191.244.237 (we will notify if Globe drifts again).

Thanks,
Malcolm Joaquin Cuady
Hakum Auto Care
jcuady@gmail.com
```

Policy module: `src/lib/busybeeEgressPlan.js`.
