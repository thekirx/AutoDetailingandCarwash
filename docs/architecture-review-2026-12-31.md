# Architecture and efficiency review (31 Dec 2026)

Scope: the staff system, the signed-in customer app and the API. Landing page and public pages were not touched (owner rule).
Lenses: architecture-efficiency-reviewer (measured findings) and codebase-design (module depth, seams). The requested
"improve-codebase-architecture" skill is not installed here; `codebase-design` is its closest match and was used instead.
Follow-up to the 22 Nov 2026 review in `architecture-review.md` (kept unchanged). Read-only except two fixes made this week (D-118, D-119).

## Current topology
- **Client:** React 19 + Vite, lazy routes. Entry chunk 283 KB raw / 87 KB gzip; charts 108 KB gzip (staff dashboards only); 64.8 MB of built assets in total (many route chunks).
- **API:** 10 Vercel functions (`api/*.js`) behind a gateway (`server/apiGateway.mjs`) that routes `?operation=`; 45 handlers, all authenticated, public by design, or scoped (`scripts/audit-api-auth.mjs`: 0 unscoped).
- **Data:** one Supabase Postgres in `ap-northeast-2` (Seoul), RLS on, service-role key only inside server functions.
- **Integrations:** BrandTxt/BusyBee SMS (server to server), web push (VAPID), Supabase Auth (open sign-up now off, D-007 closed 31 Dec).
- **Trust boundaries:** browser to API (bearer token, checked per handler); API to database (service role); API to BrandTxt (key and client id in server env).

## Critical flow, measured: a staff status tap
`POST /api/booking-status` -> status save -> `notifyBookingStatus` -> app notice + staff bells + customer text.
- One notification makes **14 backend requests** (15 for "for payment"): `app_settings` x3, `push_subscriptions` x2-3, `user_notifications` x2, `staff_profiles`, `staff_branch_assignments`, `customers`, `notification_templates`, auth user lookup, `sms_events`, and the one SendSMS.
- Before 30 Dec: 4-10 s per tap. After: **0.6-1.5 s** (live, Vercel link, 8 of 8 journey tests). Cause and fix below.

## Confirmed findings
| # | Tag | Sev | Finding | Evidence | Action |
|---|---|---|---|---|---|
| 1 | performance | **high** | API ran in Washington (`iad1`), database in Seoul: every database call crossed the Pacific twice | `x-vercel-id` `sin1::iad1`; Supabase region `ap-northeast-2`; taps 4-10 s | **Fixed (D-119)**: `regions: ["icn1"]`; taps 0.6-1.5 s; `tests/vercelFunctionRegion.test.js` |
| 2 | performance | med | A tap waited for BrandTxt (~5 s) | live timings; D-113 | **Fixed (D-118)**: text finishes after the reply (`server/runInBackground.mjs`); texts still sent and logged 5 of 5 live |
| 3 | reliability | med | `runInBackground` relies on Vercel's request-context hook (the one `@vercel/functions` reads) with no package. If the platform changed it, texts would still send locally and in tests but could be frozen with the function | code review; live 5 of 5 texts after the reply | Watch: `scripts/sms-delivery-audit.mjs` and the Owner card show a missing text. Option: add `@vercel/functions` (small, first party). Not done: no failure observed |
| 4 | performance | low | `app_settings` is read 3 times and `push_subscriptions` 2-3 times per notification | request count above | Not fixed: about 30 ms in Seoul; changing it risks the notification rules for no visible gain. Candidate for a per-call settings snapshot if taps ever slow again |
| 5 | cost | info | 67 unused indexes (Supabase advisor, INFO) | advisor | Not touched: dropping indexes is a production schema change, and storage cost at this size is negligible |
| 6 | performance | info | 3 tables with more than one permissive policy per role/action (advisor WARN) | advisor | Not touched: tiny tables, correctness over speed; needs a policy rewrite with authorization |
| 7 | maintainability | med | Very large screens: `PosPage` 3,201 lines, `OperationsPages` 2,509, `BookingBoardPage` 2,308, `NotificationsPage` 2,058 | `wc -l` | Not changed: a rewrite of the cash-handling screen is higher risk than the gain; covered by mock and live tests. Split only together with a feature change, one panel at a time (as `PosPanels` already is) |
| 8 | maintainability | low | The `try { notify = await notifyBookingStatus(...) } catch` pattern is repeated in 3 handlers | grep | Not changed: three lines each, and each caller records the error differently |
| 9 | correctness | info | Security advisor: 1 definer view, 12 anon-callable and 89 signed-in-callable definer functions, leaked-password check off | advisor | Reviewed and kept 28 Dec (D-117); leaked-password check needs the Supabase Pro plan |

## Module depth (codebase-design)
- `notifyBookingStatus(booking, status, { deferSms, defer })` is a **deep module**: callers pass a booking and a status; the gate (phone, opt-in, mute, eligible status), template, three channels and the log sit behind it. Deleting it would spread that logic across three handlers. Its seam is already tested through one fake backend (37 checks), and the background runner is an injected adapter (`defer`), so tests await the text instead of sleeping.
- `runInBackground` is deliberately tiny and single-purpose (one adapter for "finish after the reply"). Two adapters exist (platform hook, plain promise), so the seam is real.
- `smsToastSuffix` replaced four copies of the same conditional in four screens.
- No circular dependency or unused package was found by the read; `npm run archify:analyze` and `graphify` give the same module map.

## Frontend consistency (frontend-ui-engineering, ux-ui-designer)
- Every role and page is walked live with axe, overflow and console checks: **653 passed, 1 failed (the parked public queue page, D-088)**.
- Source scan of staff and customer screens: 0 `<img>` without alt, 0 clickable `div` without a role (one aria-hidden dismiss scrim), 0 inline hex colours in styles; the only `<button>` without `type` inside a form is the public complaints submit button (correct default, parked page).
- Not run: a new visual redesign. There was no inconsistency to fix, and the owner rule forbids touching the public design.

## Recommended target state and order
1. Done: region and background text (this week).
2. Watch for 30 days: tap times (target under 2 s), unconfirmed-text count, `x-vercel-id` ending `::icn1::`.
3. Only if taps slow again: per-call settings snapshot (finding 4).
4. With the next feature on each screen: carve one panel out of the giant pages (finding 7).
5. Needs your authorization before anyone touches it: unused indexes, permissive policies.

## Risks and rollback
- Region: roll back by deleting `regions` from `vercel.json` and redeploying (one commit). Risk: a Seoul outage hits the API and the database together; they were already coupled through the database.
- Background text: roll back by removing `{ deferSms: true }` from the three callers; behaviour returns to waiting for the text.

## Acceptance metrics
Status tap under 2 s live; `npm test` green; live journey 8 of 8; live walk with no new failure; `probe:envs` same build on both addresses; 0 handlers unauthenticated.
