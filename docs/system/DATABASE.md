# Database health (Supabase `lybxhpzzqqyqswvuwpxv`, production, the only database)

Checked 26 Dec 2026 with the owner's personal access token (kept outside the repo in `~/.hakum-qa/supabase-pat.txt`, given for 7 days, until 2 Jan 2027). Every check below is read-only: SQL runs as `supabase_read_only_user` through the Management API (`read_only: true`), and the timings are real QA staff sessions through the public API.

## How to re-run

| What | Command |
|---|---|
| Who sees which rows (18 QA accounts x 5 tables, ids fingerprinted) | `node --env-file=.env scripts/rls-visibility-snapshot.mjs > before.json`, then after a policy change `... --compare before.json` (must say `identical`) |
| Advisors (security, performance) | `GET https://api.supabase.com/v1/projects/lybxhpzzqqyqswvuwpxv/advisors/security` and `/performance`, header `Authorization: Bearer <token>` |
| Read-only SQL | `POST .../database/query` with `{"query": "...", "read_only": true}` |
| Every screen's writes, reads and function calls vs live rights and policies (27 Dec: 1 finding, D-094, fixed and applied the same day; now 0 findings) | `node scripts/qa/frontend-write-policy-audit.mjs` |
| RLS / permission errors real users hit (production logs, up to 24 h) | `node scripts/db-rls-error-scan.mjs 24` |

## Size and shape

- PostgreSQL 17.6, 70 MB, 100 tables in `public`; the biggest is `queue_events` (34k rows, 11 MB). 22 of 60 connections in use.
- Statement limits: `anon` 3 s, `authenticated` 8 s. A signed-in read slower than 8 s fails, and the page shows an error or goes blank.

## Results

| Check | Result |
|---|---|
| RLS on every `public` table | yes, 100 of 100. Three have RLS and no policy (`event_registrations`, `queue_number_counters`, `queue_number_counters_persistent`), so only server code can touch them: intended |
| Signed-out reads through the public API | refused for bookings, customers, staff_profiles, booking_contacts, queue counters (401) |
| Advisor ERROR: `booking_contacts` is a SECURITY DEFINER view | reviewed, by design: it carries its own row filter (own bookings, or roles allowed to see customer contacts at their branches) with `security_barrier`, and `anon` has no grant (checked: 401) |
| Advisor WARN: 12 functions callable signed out | reviewed: 9 are the public site's own reads (`get_public_*`, `referral_program_settings`, `submit_public_ops_form`); `is_operational_staff()` returns `false` for a visitor; `sync_pos_handoff_from_booking` is a trigger function and cannot run as an RPC. No change |
| Advisor WARN: 89 SECURITY DEFINER functions callable when signed in (86 until 28 Dec) | the app's RLS helpers and RPCs; each checks the caller inside. No change. 28 Dec (D-036): `request_sale_void`, `decide_sale_void` and `can_approve_sale_void` added; each reads the caller's role and grants, none is callable signed out. The audit trigger function (D-105) is not callable by any browser role. The 86th, `my_active_assignment_booking_ids()` (added 26 Dec by D-048), returns only the signed-in person's own pending/active ticket ids; `anon` cannot run it |
| Advisors re-read 2 Jan 2027 (new token) | no new finding: 1 ERROR (the reviewed `booking_contacts` view; signed-out `select` is refused, checked), 11 functions callable signed out (was 12), 83 callable signed in (was 89), 2 INFO tables with RLS and no policy, 69 performance notes (66 unused indexes on a young shop, 3 permissive-policy pairs already listed). Nothing changed |
| Advisor WARN: leaked-password protection off | an Auth setting: owner (dashboard), see D-007 |
| Advisor WARN: 3 tables with two permissive read policies | `bookings` (update), `pos_handoffs`, `queue_events`: small tables, measured fast; left |
| Duplicate indexes | none |
| Foreign keys without an index | none |
| Unused indexes | 67, a few hundred KB in all, 28 of them back a UNIQUE rule. Left: dropping them gains nothing at this size |
| Duplicate active customers (same mobile, normalised) | none. 3 numbers repeat only across archived records (the owner's own number: 1 active + 2 archived) |
| Duplicate active cars (same plate, normalised) | none. No car points at a missing customer; 33 walk-in cars have no customer |
| Duplicate staff (same sign-in address) | none. 6 staff profiles have no login: all archived and inactive |
| A ticket paid twice | none. 352 sales have no ticket: all product/merch sales (329 paid, 23 voided) |
| Same plate open twice | 8 test plates (`QACOS26` x14, `QAWIZ99` x6, `ABC 1234`, `NKA09244`, `NKA10104`, `PUSHAUD`, `SLSE2E`, `TGD2134`) left "waiting" at Bacoor from Aug-Dec tests. The board does not show them (checked as the Bacoor Team Lead: 12 open tickets on the board, all D-046 / D-052). Not cleaned: cleaning means cancelling through the app, owner decision with D-046 |
| Migration history | `supabase_migrations.schema_migrations` ends at 18 Dec; the two 22 Dec migrations, the 26 Dec D-048 migration and the four 27 Dec migrations (`20261227120000`, `130000`, `140000`, `150000`) are applied (their function, trigger and policies are live) but not recorded. Harmless; record them next time the CLI is linked (D-089) |

## Rights and policies the screens need (27 Dec)

The frontend write audit found one gap: `branches` has no UPDATE right or policy for signed-in users, so the Owner's network geofence and shift save fails (D-094). The fix is `supabase/migrations/20261227120000_branch_attendance_settings_write.sql`: UPDATE on the 4 attendance columns only, one policy (Owner, or ASA with the branches grant), no security definer. **Applied on production 27 Dec with the owner's approval** (dry-run first; who-sees-what snapshot identical; live proof `node --env-file=.env scripts/qa/prove-branch-settings-write.mjs`: the Owner changes the row, other roles change 0 rows, the row is restored). Undo: `scripts/rollback/20261227120000_branch_attendance_settings_write.revert.sql`. Everything else the screens write (53 tables), read (84 tables and views) and call (53 functions) is allowed where it must be. Production logs for the 24 h to 27 Dec 02:46 UTC: 0 RLS or permission errors from browsers in 92,392 data calls.

## Migrations applied 27 Dec

Each is guarded (refuses to run if the live function has changed), has an exact undo in `scripts/rollback/`, was dry-run on production inside a transaction that was rolled back, and was then applied with the owner's approval on 27 Dec. After all four: who-sees-what identical, write audit clean, logs scan clean, live walk 121 passed.

| Migration | Defect | What it changes | Proof on production (27 Dec) |
|---|---|---|---|
| `20261227130000_drop_twilio_completion_sms.sql` | D-066 | drops the never-sent Twilio completion-text trigger; marks its 15 pending rows cancelled | OK, rolled back |
| `20261227140000_sheet_gross_counts_refunds.sql` | D-055 | Daily Sheet server gross and discounts count refunded tickets, like the screen | refund-day sheets matching the stored gross: 0/38 now, 38/38 with it; net and over/short unchanged |
| `20261227150000_access_by_grant_only.sql` | D-056 | removes the by-name rule from 7 finance, payroll, sheet and content functions | Owner and the 3 real ASAs keep every right, Team Lead refused, same before and after |

Also applied 27 Dec: `20261227120000_branch_attendance_settings_write.sql` (D-094).

## Speed: the one real problem (D-048, fixed 26 Dec)

Before: per-row policy helpers. Timed 26 Dec as real QA accounts (3 runs each, 1,000 rows):

| Read | Owner / Admin | Team Lead | Investor | Crew |
|---|---|---|---|---|
| `crew_kpi_summary` (count) | 0.13-0.27 s | **8.1 s, fails** | 3.7 s | 0.15 s |
| `queue_assignments` | fast | **5.0 s** | 2.0 s | 0.10 s |
| `staff_attendance` | 1.0 s | 1.7 s | 1.1 s | 1.0 s |
| `bookings` | 0.15 s | 0.15 s | 0.85 s | 0.13 s |
| finance, expenses, sales, customers, vehicles | 0.1-0.4 s | 0.1-0.5 s | 0.1-0.2 s | 0.1-0.3 s |

Cause: `queue_assignments`, `bookings` and `staff_attendance` still call `can_read_queue_assignment(...)`, `staff_is_assigned_to_booking(id)`, `user_has_branch_access(branch)` and `can_manage_branch(branch_slug)` once for every row, and each call reads `staff_profiles` again (13.9 million scans of a 53-row table since June). The 22 Dec migration fixed the same pattern on 8 other policies.

Fix: `supabase/migrations/20261226120000_rls_set_based_reads.sql` (test `tests/rlsSetBasedReads.test.js`, red first). Same access rules, computed once per query. It refuses to run if any policy text has changed. It was dry-run on production twice (rolled back), then **applied on production 26 Dec with the owner's approval**. An exact undo is kept in `scripts/rollback/20261226120000_rls_set_based_reads.revert.sql`.

Proof after applying (26 Dec):

- Same rows for everyone: `node --env-file=.env scripts/rls-visibility-snapshot.mjs --compare e2e/.output/rls-before-20261226.json` printed `identical: 18 accounts x 5 tables` (row counts and md5 of the sorted ids for bookings, queue_assignments, staff_attendance, vehicles, crew_kpi_summary).
- The Bacoor Team Lead queue board still shows the same 12 open tickets.
- Timings after (3 runs each, same script `scripts/db-read-timings.mjs`):

| Read | Owner | Team Lead (Bacoor, Batangas) | Investor | Crew |
|---|---|---|---|---|
| `crew_kpi_summary` (count) | 0.11-0.15 s | 0.11-0.17 s (was **8.1 s, failing**) | 0.13-0.16 s (was 3.7 s) | 0.10-0.12 s |
| `queue_assignments` | 0.10 s | 0.10-0.15 s (was 5.0 s) | 0.12-0.14 s (was 2.0 s) | 0.10 s |
| `staff_attendance` | 0.09-0.11 s (was 1.0 s) | 0.10-0.13 s (was 1.7 s) | 0.09-0.10 s (was 1.1 s) | 0.09 s (was 1.0 s) |
| `bookings` | 0.10 s | 0.09-0.18 s | 0.10-0.14 s (was 0.85 s) | 0.10 s |

- Under load: `scripts/db-load-burst.mjs` sent 90 heavy reads at once (Team Lead x2, Investor; staff_profiles, crew KPI, queue assignments, attendance, bookings): 0 errors, median 1.7 s, slowest 3.4 s (under the 8 s limit; the waiting is the connection queue, not the policies).
- Advisors re-run: no new finding except the expected one for the new helper (see above); nothing else changed.
