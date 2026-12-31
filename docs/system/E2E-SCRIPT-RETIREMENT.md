# Old end-to-end scripts → Playwright

The 46 `scripts/e2e-*.mjs` files were written one request at a time (Puppeteer packs, live smoke scripts, "Part N" checks). Each is retired **only after** its scenario exists in Playwright (`e2e/`) and has run green. "Reaches production" means the script talks to the live Supabase project or main domain.

| Script | Reaches production | Covered by (Playwright) | Status |
|---|---|---|---|
| e2e-nav-walk | no | `e2e/matrix/page-walk` (every persona × every page × device) | **replaced** |
| e2e-role-qa | no | `e2e/matrix/route-access` (allow + deny per persona) | **replaced** |
| e2e-role-qa-wave | no | `e2e/matrix/*` + `e2e/live/journeys` | replace after live journeys |
| e2e-sidebar-820 | no | `e2e/mock/admin-responsive` + `laptop-1024`/`tablet-768` projects | **replaced** |
| e2e-ui-p0 | no | `e2e/mock/whole-system` (sign-in, queue, POS) + live auth setup | replace after live auth |
| e2e-ui-money | no | `e2e/mock/whole-system` (Daily Sheet, Finance to the peso) | **replaced** |
| e2e-money-path-ui | no | `e2e/mock/whole-system` finance + `e2e/live/journeys/daily-operation` | replace after live day |
| e2e-revision-qa | no | `e2e/matrix/page-walk` | **replaced** |
| e2e-push-and-redirect-ui | no | `e2e/live/journeys/notifications` + DEVICE-CHECK | replace after live notifications |
| e2e-lifecycle-walk | no | `e2e/matrix/page-walk` screenshots | **replaced** |
| e2e-lifecycle-day / -day-close / -flops | no (local, real logins) | `e2e/live/journeys/daily-operation` | replace after live day |
| e2e-newrequest | no | unit tests + live journeys | review, then retire |
| e2e-ultimate-readiness | no | `npm run verify` + `e2e/run.mjs` | retire with the above |
| e2e-queue-sms-pos | yes | `e2e/live/journeys/daily-operation` + `notifications` | replace after live day |
| e2e-real-customer-status-sms | yes | `e2e/live/journeys/notifications` | replace after live notifications |
| e2e-customer-notify-crm | yes | `e2e/live/journeys/notifications` | replace after live notifications |
| e2e-push-notifications / e2e-push-real | yes | `e2e/live/journeys/notifications` + DEVICE-CHECK | replace after device pass |
| e2e-maintenance-arrive | yes | `e2e/live/journeys/maintenance` | replace after live maintenance |
| e2e-walkin-history-transfer / e2e-history-banner | yes | `e2e/live/journeys/account-creation` | replace after account creation |
| e2e-daily-sheet-money | yes | `e2e/live/journeys/daily-operation` | replace after live day |
| e2e-pos-ticket-customer / e2e-pos-part2 | yes | `e2e/live/journeys/daily-operation` (POS) | replace after live day |
| e2e-plate-vehicle-queue | yes | `e2e/live/journeys/daily-operation` (intake) | replace after live day |
| e2e-sales-bookings | yes | `e2e/live/journeys/customer` (bookings) | replace after live journeys |
| e2e-planning / e2e-part6-planning / e2e-ui-forms | yes | `e2e/live/journeys/planning-forms` | to write |
| e2e-attendance | yes | `e2e/live/journeys/daily-operation` (clock-in) | replace after live day |
| e2e-db-rbac-refusals / e2e-rbac-matrix / e2e-rbac-part1 | yes | `e2e/live/route-access` (database refusal per persona) | replace after live access |
| e2e-data-integrity | yes | nightly read-only integrity check (`scripts/audit-db-deep.mjs`) | keep as the integrity job |
| e2e-live-mutations / e2e-main-domain-and-system-verify / e2e-readiness / e2e-request-brief / e2e-ops-cutover | yes | `e2e/live` smoke on vercel/prod | retire after first green live run |
| e2e-part4-crew-tasks / e2e-part5-finance / e2e-part7-crm-bookings / e2e-part8 / e2e-queue-part3 | yes | schema smoke folded into unit contracts + live journeys | retire after first green live run |

## Proofs that act on production, and clean up after themselves (31 Dec 2026)
| Script | What it does | What it leaves |
|---|---|---|
| `scripts/prove-clock-in.mjs` | the clock-in rules at Dasmariñas, as the QA crew account, inside one transaction that always rolls back | nothing |
| `scripts/prove-concurrency.mjs` | 20 queue numbers at once on a made-up branch in 2099; 8 simultaneous clock-ins of the QA crew (then deleted); a read burst | nothing (it deletes its own rows and says so) |
| `scripts/db-load-burst.mjs` | parallel heavy reads as QA staff (read-only); stops if a sign-in is refused | nothing |
| `scripts/prove-rpc-guards.mjs` | every full-rights database function called as a customer, and the data-changing ones as the wrong role, in one rolled-back transaction (D-122, D-123, D-124) | nothing |
| `scripts/prove-flow-contracts.mjs` | the 11 screen saves (also pressed in the mocked browser: e2e/mock/screen-saves.spec.js), each as the right person, in one rolled-back transaction (K26, D-126) | nothing |
| `scripts/prove-customer-reads.mjs` | who may read customers and booking phones, one account per role, against the owner's decision that customers are shared (K25, D-125) | nothing |
| `scripts/clean-test-day.mjs` | after a test day: removes the QA crew's pay line on the returned `[E2E]` sheet (then the empty sheet) and their released assignments on cancelled tickets, so `npm run ready` stays GO | nothing |
| `e2e/live/full-day.spec.js` | a whole shop day at Batangas through the screens, then reversed through the app | voided sales, a returned sheet tagged `[E2E]`, absent rows |

Rule: do not run any "reaches production" script by hand any more. The live Playwright runs tag, reverse and check every write. The old scripts do not.
