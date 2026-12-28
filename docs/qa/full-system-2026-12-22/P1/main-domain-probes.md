# Main-domain read-only probes — 2026-12-22T10:33:52.564Z

Target: https://www.hakumautocare.com and its Supabase REST as the public anon role. No password, no session, no write that carries data, no route that can send a message or run a cron job.

**113 PASS · 6 FAIL · 119 total**

| ID | Probe | Expected | Got | Result | Note |
|---|---|---|---|---|---|
| V-S01/S03.1 | GET /api/provision-staff (no token, GET) | 400/401/403/405, no internals | 405 application/json | PASS |  |
| V-S01/S03.2 | POST /api/provision-staff (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.3 | POST /api/provision-staff (no token, POST malformed JSON) | 400/401/403/405, no internals | 500 application/json | FAIL |  |
| V-S01/S03.4 | POST /api/provision-staff (forged bearer, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.5 | GET /api/update-staff (no token, GET) | 400/401/403/405, no internals | 405 application/json | PASS |  |
| V-S01/S03.6 | POST /api/update-staff (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.7 | POST /api/update-staff (no token, POST malformed JSON) | 400/401/403/405, no internals | 500 application/json | FAIL |  |
| V-S01/S03.8 | POST /api/update-staff (forged bearer, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.9 | GET /api/customer-history (no token, GET) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.10 | POST /api/customer-history (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.11 | POST /api/customer-history (no token, POST malformed JSON) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.12 | POST /api/customer-history (forged bearer, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.13 | GET /api/customer-portal (no token, GET) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.14 | POST /api/customer-portal (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.15 | POST /api/customer-portal (no token, POST malformed JSON) | 400/401/403/405, no internals | 500 application/json | FAIL |  |
| V-S01/S03.16 | POST /api/customer-portal (forged bearer, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.17 | GET /api/vehicle-transfer (no token, GET) | 400/401/403/405, no internals | 405 application/json | PASS |  |
| V-S01/S03.18 | POST /api/vehicle-transfer (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.19 | POST /api/vehicle-transfer (no token, POST malformed JSON) | 400/401/403/405, no internals | 500 application/json | FAIL |  |
| V-S01/S03.20 | POST /api/vehicle-transfer (forged bearer, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.21 | GET /api/data-center (no token, GET) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.22 | POST /api/data-center (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.23 | POST /api/data-center (no token, POST malformed JSON) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.24 | POST /api/data-center (forged bearer, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.25 | GET /api/notification-settings (no token, GET) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.26 | POST /api/notification-settings (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.27 | POST /api/notification-settings (no token, POST malformed JSON) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.28 | POST /api/notification-settings (forged bearer, POST {}) | 400/401/403/405, no internals | 403 application/json | PASS |  |
| V-S01/S03.29 | GET /api/notification-config (no token, GET) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.30 | POST /api/notification-config (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.31 | POST /api/notification-config (no token, POST malformed JSON) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.32 | POST /api/notification-config (forged bearer, POST {}) | 400/401/403/405, no internals | 403 application/json | PASS |  |
| V-S01/S03.33 | GET /api/notification-templates (no token, GET) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.34 | POST /api/notification-templates (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.35 | POST /api/notification-templates (no token, POST malformed JSON) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.36 | POST /api/notification-templates (forged bearer, POST {}) | 400/401/403/405, no internals | 403 application/json | PASS |  |
| V-S01/S03.37 | GET /api/booking-status (no token, GET) | 400/401/403/405, no internals | 405 application/json | PASS |  |
| V-S01/S03.38 | POST /api/booking-status (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.39 | POST /api/booking-status (no token, POST malformed JSON) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.40 | POST /api/booking-status (forged bearer, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.41 | GET /api/maintenance-schedules (no token, GET) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.42 | POST /api/maintenance-schedules (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.43 | POST /api/maintenance-schedules (no token, POST malformed JSON) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.44 | POST /api/maintenance-schedules (forged bearer, POST {}) | 400/401/403/405, no internals | 403 application/json | PASS |  |
| V-S01/S03.45 | GET /api/points-shop (no token, GET) | 400/401/403/405, no internals | 405 application/json | PASS |  |
| V-S01/S03.46 | POST /api/points-shop (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.47 | POST /api/points-shop (no token, POST malformed JSON) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.48 | POST /api/points-shop (forged bearer, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.49 | GET /api/referral-staff (no token, GET) | 400/401/403/405, no internals | 200 application/json | FAIL |  |
| V-S01/S03.50 | POST /api/referral-staff (no token, POST {}) | 400/401/403/405, no internals | 405 application/json | PASS |  |
| V-S01/S03.51 | POST /api/referral-staff (no token, POST malformed JSON) | 400/401/403/405, no internals | 405 application/json | PASS |  |
| V-S01/S03.52 | POST /api/referral-staff (forged bearer, POST {}) | 400/401/403/405, no internals | 405 application/json | PASS |  |
| V-S01/S03.53 | GET /api/provision-customer (no token, GET) | 400/401/403/405, no internals | 405 application/json | PASS |  |
| V-S01/S03.54 | POST /api/provision-customer (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.55 | POST /api/provision-customer (no token, POST malformed JSON) | 400/401/403/405, no internals | 500 application/json | FAIL |  |
| V-S01/S03.56 | POST /api/provision-customer (forged bearer, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.57 | GET /api/accessory-points (no token, GET) | 400/401/403/405, no internals | 405 application/json | PASS |  |
| V-S01/S03.58 | POST /api/accessory-points (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.59 | POST /api/accessory-points (no token, POST malformed JSON) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.60 | POST /api/accessory-points (forged bearer, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.61 | GET /api/referral-program (no token, GET) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.62 | POST /api/referral-program (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.63 | POST /api/referral-program (no token, POST malformed JSON) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.64 | POST /api/referral-program (forged bearer, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.65 | GET /api/notification-broadcast-kinds (no token, GET) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.66 | POST /api/notification-broadcast-kinds (no token, POST {}) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.67 | POST /api/notification-broadcast-kinds (no token, POST malformed JSON) | 400/401/403/405, no internals | 401 application/json | PASS |  |
| V-S01/S03.68 | POST /api/notification-broadcast-kinds (forged bearer, POST {}) | 400/401/403/405, no internals | 403 application/json | PASS |  |
| V-S02.public-inquiry | PUT /api/public-inquiry | 405 (or 4xx), no 5xx | 405 | PASS |  |
| V-S02.public-book | PUT /api/public-book | 405 (or 4xx), no 5xx | 405 | PASS |  |
| V-S02.customer-signup | PUT /api/customer-signup | 405 (or 4xx), no 5xx | 405 | PASS |  |
| V-S02.customer-auth-lookup | PUT /api/customer-auth-lookup | 405 (or 4xx), no 5xx | 405 | PASS |  |
| V-S02.plate-lookup | PUT /api/plate-lookup | 405 (or 4xx), no 5xx | 405 | PASS |  |
| V-S12./signin | headers on /signin | HSTS, nosniff, frame, CSP, referrer, permissions | 200; missing: none | PASS |  |
| V-S12.robots/signin | X-Robots-Tag on /signin | noindex for operations/app | (none) | PASS |  |
| V-S12./operations/login | headers on /operations/login | HSTS, nosniff, frame, CSP, referrer, permissions | 200; missing: none | PASS |  |
| V-S12.robots/operations/login | X-Robots-Tag on /operations/login | noindex for operations/app | noindex, nofollow | PASS |  |
| V-S12./queue/bacoor | headers on /queue/bacoor | HSTS, nosniff, frame, CSP, referrer, permissions | 200; missing: none | PASS |  |
| V-S12.csp | CSP is not wildcard-script and denies framing | no 'unsafe-eval'; frame-ancestors 'none'; default-src 'self' | unsafe-eval:false frame-ancestors-none:true unsafe-inline-script:true | PASS | script-src still allows 'unsafe-inline' (note, S3 hardening) |
| V-S13.redirect | GET /signin?next=https://evil.example | no redirect to an external host | 200  | PASS |  |
| V-S13.redirect | GET /signin?redirect=//evil.example | no redirect to an external host | 200  | PASS |  |
| V-S13.redirect | GET /operations/login?next=//evil.example | no redirect to an external host | 200  | PASS |  |
| V-P05.404 | GET /no-such-page-qa | friendly 200 shell or 404, never 5xx, no internals | 200 | PASS |  |
| V-P05.404 | GET /operations/no-such | friendly 200 shell or 404, never 5xx, no internals | 200 | PASS |  |
| V-P05.404 | GET /api/no-such-handler | friendly 200 shell or 404, never 5xx, no internals | 404 | PASS |  |
| FE-04.route | GET /signin | 200 | 200 | PASS |  |
| FE-04.route | GET /signup | 200 | 200 | PASS |  |
| FE-04.route | GET /operations/login | 200 | 200 | PASS |  |
| FE-04.route | GET /queue/bacoor | 200 | 200 | PASS |  |
| FE-04.route | GET /queue/bacoor/tv | 200 | 200 | PASS |  |
| FE-04.route | GET /book | 200 | 200 | PASS |  |
| FE-04.route | GET /version.json | 200 | 200 | PASS |  |
| FE-04.route | GET /manifest.webmanifest | 200 | 200 | PASS |  |
| FE-04.route | GET /push-sw.js | 200 | 200 | PASS |  |
| V-S05.anon.customers | anon SELECT customers | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.bookings | anon SELECT bookings | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.sales | anon SELECT sales | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.staff_profiles | anon SELECT staff_profiles | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.staff_attendance | anon SELECT staff_attendance | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.expenses | anon SELECT expenses | no rows (401/403/404/empty) | 200 rows=0 range=*/0 | PASS |  |
| V-S05.anon.daily_sheets | anon SELECT daily_sheets | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.pos_handoffs | anon SELECT pos_handoffs | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.queue_assignments | anon SELECT queue_assignments | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.queue_events | anon SELECT queue_events | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.user_notifications | anon SELECT user_notifications | no rows (401/403/404/empty) | 200 rows=0 range=*/0 | PASS |  |
| V-S05.anon.sms_events | anon SELECT sms_events | no rows (401/403/404/empty) | 200 rows=0 range=*/0 | PASS |  |
| V-S05.anon.vehicles | anon SELECT vehicles | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.push_subscriptions | anon SELECT push_subscriptions | no rows (401/403/404/empty) | 200 rows=0 range=*/0 | PASS |  |
| V-S05.anon.permission_grants | anon SELECT permission_grants | no rows (401/403/404/empty) | 404 rows=n/a range= | PASS |  |
| V-S05.anon.transactions | anon SELECT transactions | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.customer_notes | anon SELECT customer_notes | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.booking_contacts | anon SELECT booking_contacts | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.app_settings | anon SELECT app_settings | no rows (401/403/404/empty) | 400 rows=n/a range= | PASS |  |
| V-S05.anon.cash_advance_requests | anon SELECT cash_advance_requests | no rows (401/403/404/empty) | 404 rows=n/a range= | PASS |  |
| V-S05.anon.payslips | anon SELECT payslips | no rows (401/403/404/empty) | 401 rows=n/a range= | PASS |  |
| V-S05.anon.audit_log | anon SELECT audit_log | no rows (401/403/404/empty) | 404 rows=n/a range= | PASS |  |
| V-S05.anonwrite | anon INSERT customers with an empty body (must be refused; empty body cannot create a usable row) | 401/403/400 | 401 | PASS | empty body, no data supplied |
| V-S10.rpc | anon call is_operational_staff (known anon-executable) | false / refused | 200 false | PASS | baseline finding 3 |
| V-S09.auth | Auth settings are readable (informational): public sign-up / autoconfirm | disable_signup true OR sign-up only via app | 200 {"external":{"anonymous_users":false,"apple":false,"azure":false,"bitbucket":false,"discord":false,"facebook":false,"snapchat":false,"figma":false,"fly":false," | PASS | read-only; compare disable_signup and mailer_autoconfirm with intended policy |
