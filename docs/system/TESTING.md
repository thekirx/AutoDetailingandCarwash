# How we test Hakum Auto Care

One page. If something here is out of date, the tests are the truth; fix this page in the same change.

How a found problem moves to fixed and documented, and how each session ends with next steps: [WORKFLOW.md](WORKFLOW.md). What the main domain and the Vercel link each show, and how each is tested: [ENVIRONMENTS.md](ENVIRONMENTS.md). Current next steps: `npm run next` (writes [NEXT.md](NEXT.md)).

## The four layers

| Layer | Command | What it proves | When |
|---|---|---|---|
| Unit (node:test, `tests/`) | `npm test` | money, queue, payroll, roles, notification rules, SMS text, the catalog contract | every change (run locally before a push) |
| E2E mocked (Playwright, `e2e/mock`, `e2e/matrix`) | `npm run e2e:mock` | every role × page × device renders, fits, has named controls, survives every safe button; route access matches `permissions.js`; the shop-day journeys with hand-worked numbers; TV board per branch | every screen change (run locally) |
| E2E live (Playwright, `e2e/live`, `e2e/matrix`) | `npm run e2e:local` → `npm run e2e:vercel` → `npm run e2e:prod` | the real backend: sign-in per role and branch, zero RLS/CORS/5xx/console errors, the full daily operation, finance changes to the peso, real SMS to the test customer, maintenance reminders, audit log | before each release |
| Devices (people) | `docs/system/DEVICE-CHECK.md` | push on the iPhone home-screen app, Android and desktop; TV board; SMS received; screen reader spot check | before each release |

**Other browser engines.** Tests tagged `@browsers` (the bell, push opt-in, the POS voice line: `e2e/mock/notifications-push-voice.spec.js`) also run on Firefox (`firefox-1280`) and WebKit (`webkit-1280`), and on the iPhone size with `E2E_WEBKIT=1`. `e2e/mock/push-delivery.spec.js` delivers a real push message to the service worker; only Chromium allows that. If Playwright's own Firefox is not installed, `E2E_FIREFOX_PATH` points at one already on disk. WebKit sends the push save through the app's service worker, where `page.route` cannot see it, so that test answers it inside the page.

**28 Dec full mock run** (every device size plus Firefox and WebKit): 2,009 passed, 178 skipped, 1 failed: desktop push opt-in, "Service worker did not start" (D-101, now fixed and passing 42/42 under load). `node e2e/run.mjs` returns Playwright's exit code (1 when any test fails); when you pipe its output, read the exit code before the pipe.

`npm run verify` (scripts/verify.mjs) picks the cheapest layers that cover what you changed and skips anything unchanged since it last passed.

## Everything is generated from the code

- **Routes** are read from `src/App.jsx` (`e2e/lib/routeCatalog.js`). Add a route and it is in every matrix test.
- **Roles** come from `ROLES` / `allowRoute` in `src/auth/permissions.js` (`e2e/lib/personas.js`).
- **Branches**: Bacoor, Batangas, Dasmariñas, Imus (`KNOWN_BRANCHES`; live runs re-read the `branches` table). Branch-scoped roles (Branch Admin, Team Lead, Crew, Detailer, Investor) get one persona per branch on live runs.
- **Devices** are Playwright projects: `desktop-1440`, `laptop-1024`, `tablet-768`, `android-412`, `iphone-390`, `tv-1920`. Tags decide which tests run where (`@walk`, `@access`, `@tv`, `@desktop-only`, `@p:<persona>`).

## Documentation the tests write

- `npm run e2e:docs` regenerates `docs/system/ROUTES.md`, `docs/system/pages/*.md` (every control on every screen) and `docs/system/COVERAGE.md` (gaps listed openly).
- Every run writes a screenshot gallery outside git: `C:\Users\jcuad\hakum-test-gallery\<date>-<target>\index.html` (filter by persona, device, result). Screenshots stay out of git because they can show customer phone numbers.
- `npm run e2e:report` opens Playwright's own report (traces and videos of failures).

## What to do for each kind of change

- **Rule, number or text**: write the unit test first, watch it fail, then fix (red → green).
- **A screen**: run `npm run e2e:mock -- --grep "<route>"`; if the journey uses a Page Object in `e2e/pages`, update it there once.
- **A new screen or route**: add a one-line purpose to `docs/system/page-notes.json`; `tests/catalogContract.test.js` fails without it. Give an operations route a `gate('<key>', …)`.
- **A new role or branch**: nothing to edit in the tests. For a branch, create its QA accounts (`e2e/live/account-creation.spec.js`) and run `npm run e2e:local`.
- **Data, RLS or SQL**: the live route-access run proves the database refuses what the screen hides; add `EXPLAIN ANALYZE` before/after for any new index.
- **After any change to a read policy (RLS)**, prove three things, in this order (done for D-048, 26 Dec):
  1. Same rows for everyone: `node --env-file=.env scripts/rls-visibility-snapshot.mjs` before (save the JSON), then `--compare <before.json>` after; it must print `identical`. Keep an exact undo in `scripts/rollback/` before applying.
  2. Speed: `WHO=<qa emails> node --env-file=.env scripts/db-read-timings.mjs` and `node --env-file=.env scripts/db-load-burst.mjs` (read-only; under the 8 s signed-in limit, 0 errors).
  3. No RLS error a user would see: the live page walk and tab walk with no button presses, every role and branch: `MAX_CLICKS=0 node e2e/run.mjs vercel -- e2e/matrix/page-walk.spec.js e2e/matrix/tab-walk.spec.js --project=desktop-1440` (with `E2E_BASE_URL` and `HAKUM_QA_KEY`). Any 401/403 (`auth-rls`), 5xx, PGRST or `violates row-level security` fails the page.
- **Filtering by page address in Git Bash:** `--grep "/operations/crm"` is turned into a Windows path and finds no tests. Put `MSYS_NO_PATHCONV=1` in front of the command.
- **A big list makes the axe scan slow:** a page walk that times out inside `axeScan` (read the trace: the long call is `AxeBuilder.analyze`) usually means the page drew too many rows at once. Fix the page (show a batch, as CRM does since D-092), not the timeout.
- **A bug**: a failing test first, then the fix; it is closed in `DEFECTS.md` only when that test is green.

## Rules that keep runs fast and never stuck

- `retries: 0`: a flaky test is a bug to fix, never to hide.
- Wait for a named element, never `networkidle` (queue and TV keep sockets open).
- Every run has a hard limit (`e2e/run.mjs`, `E2E_LIMIT_MIN`, default 45 min) and every test its own timeout.
- Do not edit `src/**` while a browser run is going (hot reload restarts pages).
- One heavy run at a time against the one dev server. Stop only processes you started.
- **The full mocked suite runs alone** (31 Dec). Run with the unit suite and a production build beside it, `npm run e2e:docs` slowed until the 45-minute limit stopped it at 1,827 of 2,264, and the long route-access tests failed waiting for "Lane closed" on a different screen for each role (load, not a bug). Docs are written only when a run ends, but records merge across the same day's runs, so after a stopped run, rerun just the missing or failed tests with `--docs` instead of the whole suite.
- **A run never reuses a server it did not start** (1 Jan, D-132). Playwright reuses whatever already listens on the port and then skips the build, so a server left by a stopped run made later runs test the night before's code. `e2e/run.mjs` now refuses to start when the port is busy (exit 2, says which port) and stops the whole process tree at the time limit. `E2E_REUSE=1` reuses on purpose. Prove a new browser test can fail: break the code it guards once, see it go red, restore.
- Filter instead of re-running everything: `npm run e2e:mock -- --project=desktop-1440 --grep "@p:tl\b"`.

## Live runs: safety rules

- Staff sign in through the password-free QA sign-in (`server/demoLoginApi.mjs`): no key on localhost, `HAKUM_QA_KEY` (an env var; the key lives in `~/.hakum-qa/qa-key.txt`, outside the repo and OneDrive: `HAKUM_QA_KEY="$(cat ~/.hakum-qa/qa-key.txt)" E2E_BASE_URL=https://hakumauto.vercel.app node e2e/run.mjs vercel -- …`) on `*.vercel.app`. On hakumautocare.com you sign in yourself once (`npm run e2e:signin`); the session is saved in git-ignored `.auth/`.
- Every write a test makes is tagged with a run id and `[E2E]`, uses `QA-` plates or the test customer's car, and is voided/refunded through the app in teardown. Finance tests assert the exact change and that totals return to the baseline.
- Real SMS go only to the test customer's own number. No SQL deletes, no migrations, no `supabase db push` from tests.

## Live runs: what the first runs taught (24 Dec)
- **Expectations follow the real account.** On live targets the route check reads the account's own staff row (role + grants) and expects what `allowRoute` says for *that* profile. A General Admin with finance grants correctly opens payroll; the generic persona would not.
- **The app decides access after the profile loads.** Checks wait for the decision (opens / Lane closed / sent away, up to 15 s) instead of reading the URL at a fixed moment.
- **Live runs are gentle on the shop's database** (D-093). local, vercel and prod all use the one production database (smallest Supabase compute). They run 2 browsers at once by default (mock runs 8); do not raise `E2E_WORKERS` on a live target during shop hours. A wave of failures where cheap reads time out is load, not the app: read the Postgres log (`/analytics/endpoints/logs`, `source = 'postgres_logs'`, SQLSTATE 57014) and re-run the failed tests alone.
- **One sign-in per account at a time.** A new QA link cancels the previous one, so workers take a lock in `.auth/` and share the saved session.
- **The QA sign-in never creates accounts.** It uses a recovery link, which refuses unknown emails ("Account not created yet"). New QA accounts are made only through Owner → Create employee account (`E2E_CREATE_ACCOUNTS=1 npm run e2e:local -- e2e/live/account-creation --project=desktop-1440 --workers=1`).
- **Slow is not broken.** A pressed control that takes more than 4 s is re-checked; recovering within 15 s is a warning with the time, never answering is a failure. Parallel browsers on the dev server cause slowness that disappears in isolation: re-run the one page with `--workers=1` before calling it an app problem.
- **Staff data lives in `staff_profiles`** (+ `staff_branch_assignments`), not `profiles`.

## When a test fails: diagnose → prove → fix → close

1. **Read what it saw.** Every failure leaves, under `e2e/.output/results/<test>/`: `error-context.md` (the page's accessibility tree at the moment it failed: what a screen reader would hear), `test-failed-1.png`, `video.webm` and `trace.zip` (`npx playwright show-trace <zip>` replays every step with network and console). The gallery (`~/hakum-test-gallery/<date>-<target>/index.html`) shows the screen next to every other role's.
2. **Decide: app or harness?** Re-run only that test, alone: `node e2e/run.mjs <target> -- <spec> --grep "<title>" --workers=1`.
   - Passes alone, failed in the full run → load/timing (harness). Make the test wait for the app's *decision* (a heading, a toast, a URL), never a fixed sleep.
   - Same failure on mock and live → app logic. Only on live → data, RLS, or the network: read the request in the trace; `e2e/lib/verify.js` reads the database (read-only) to see what was actually saved.
   - "Lane closed" where `permissions.js` says yes → the router and the page disagree (see D-033); the fix belongs in `allowRoute`, with a row in `tests/routeGateMatchesPage.test.js`.
3. **Prove it.** Write the smallest failing test first: a unit test in `tests/` when the logic can be called directly (fast, exact), otherwise a Playwright check. Watch it fail for the reason you think.
4. **Fix** the code, not the test. A test may only change when the *intended behaviour* changed, and then `FLOWS.md` changes with it.
5. **Verify**: the new test, then `npm test`, then `npm run e2e:mock` (or the affected slice), then lint. For live-only bugs, the live slice too.
6. **Close**: add/close the row in `DEFECTS.md` with the proving test's name. Run `graphify update .`.

**Never on production**: SQL deletes, migrations, `supabase db push`, Auth/security settings. Live writes go through the app's screens, are tagged `[E2E] <run id>`, and are reversed through the app (cancel). If the app has no way to reverse something (e.g. a sale, D-036), the live test does not do it.

## Live journeys

| Spec | Turn on with | Writes | Reversal |
|---|---|---|---|
| `e2e/live/accounts.spec.js` | always (read-only) | none | — |
| `e2e/live/account-creation.spec.js` | `E2E_CREATE_ACCOUNTS=1` | QA staff via Owner → Create employee account (idempotent) | none needed; QA accounts are kept |
| `e2e/live/daily-operation.spec.js` | `E2E_JOURNEY=1` + `E2E_CUSTOMER_PHONE`, `E2E_CUSTOMER_PLATE` in `.env.local` | test car on the owner's account (once); a queue ticket per open branch; real SMS to that phone only | Team Lead cancels each ticket with the run id; the cancel step also cleans up after a failed run |

Local live runs serve a production build with a throwaway QA key (see `e2e/run.mjs`); `E2E_SERVER=dev` uses the dev server instead. `E2E_OUT=<folder>` gives a run its own results folder when two run at once.

## What the 24 Dec live runs taught

- **Mocked tests must ask for the \`backend\` fixture** (\`async ({ page, backend })\`), even when they don't use it: the mocked sign-in is installed by that fixture. Without it the page quietly lands on the login screen and the test fails for the wrong reason.
- **Never run the reminder jobs by hand on production to "test" them**: the maintenance job reminds *every* due customer (15 on 24 Dec), not only the owner. Prove the rules with \`tests/maintenanceReminderDelivery.test.js\` and read the result live (read-only) instead.
- **A test that times out on "the screen didn't move on" may be an app freeze, not a slow test.** Read the request in the trace: \`status -1\` means the server never answered (that is how D-042 was found).
- **Two runs at once:** give each its own \`E2E_OUT\`; servers build into \`e2e/.output/dist-<port>\`, so ports never share a bundle.
- **Clean-up is a test step, not an afterthought**: the journey's cancel step cancels every open test-car ticket the Team Lead made in the last 3 hours, so a failed run is cleaned by the next one.

Results on 24 Dec (local, production database): live matrix 3,202 / 3,202 across 27 accounts × 6 devices (after the D-044 / maintenance-tab fixes and re-running 48 tests whose artifacts a parallel run had deleted); live daily-operation journey 5 / 5 at Bacoor and Batangas; unit 3,262 / 3,262.

## Staying on track: the scenario catalogue

[SCENARIOS.md](SCENARIOS.md) is the master list: every scenario, who does it, what must happen, the test that proves it, and its state (covered / partial / gap / owner / manual / blocked). `tests/scenarioCatalog.test.js` fails `npm test` when the list drifts from the code: a cited file is missing, a `covered` row names no test, or a ticket status or `/api` file has no row.

**Order of work for any change:**
1. Find (or add) the scenario row. New behaviour = new row first.
2. Write the failing test it names (unit if the rule is pure; mock if it needs the screen; live only for the real system).
3. Make it pass with the smallest change. Run `npm test`, then the affected mock slice (`node e2e/run.mjs mock -- <spec> --grep "<title>"`).
4. Set the row's state, log anything surprising in DEFECTS.md, run `graphify update .`.
5. Before release: full `npm test`, `npm run e2e:mock`, lint, build; then the live matrix and journey.

**A test that passes on its first run proves nothing yet.** Check that it can fail: e.g. the redo test first asserted "no redo message" against a mock that never records messages in that scenario, so it could not fail. It now watches the browser's own `/api/notify-booking` requests and also asserts the messages that *should* go out.

## Reading the database audit (24 Dec)

`node scripts/audit-db-deep.mjs` is read-only and writes its report to `e2e-evidence/db-audit/` (outside git). Production holds **sample history tagged `[seed:jun2025-nov2026]`** next to real trading, and old `QA TEST` tickets. Before treating a finding as a real problem, check the tags on the rows behind it:
- 2 approved sheets "do not match their sales" → both seed days (D-051). Every real day agrees.
- 6 tickets stuck at payment → 3 seed, 3 QA TEST (D-052). No real unpaid car.
- 1 of 46 staff has push on, the Owner on 3 devices (D-053) → a real gap, fixed per phone, not in code.
- The Supabase advisors need a working personal access token (D-054).

## Tabs and finance (24 Dec)

- `e2e/matrix/tab-walk.spec.js` opens every tab inside every page for every role on desktop-1440 and iphone-390 and adds one gallery picture per tab (`<page>--tab-<name>.jpg`). Finance is opened by address for exactly the tabs `visibleFinanceTabs()` gives each role, and the title must name the tab.
- Both walks fail when a database table or view name (read from `supabase/migrations`) shows on screen.
- `tests/moneyContractMatchesCode.test.js` runs the formula written in MONEY-CONTRACT.md against the code and checks FINANCE.md's who-sees-what column against `visibleFinanceTabs()`. Change a money rule in the code, the contract and FINANCE.md together, or it fails.
- Run the tabs alone: `node e2e/run.mjs mock -- e2e/matrix/tab-walk.spec.js --project=desktop-1440 --project=iphone-390`.

## The background reminder sweep

Any staff screen asks the server, once per browser session, to run reminders that are due (`/api/notifications?operation=automation-sweep`, `src/layouts/OperationsLayout.jsx`). The server has a 5-minute cooldown and quiet hours, and each reminder checks for an earlier send first (booking reminders in `sms_events`, maintenance by `last_notified_at`, visit ratings by their sent mark). So a live test that opens staff screens sends nothing staff opening the app would not. The mocked backend answers it as skipped and records it in `backend.backgroundCalls`; `writeCalls` stays for what a user saves (`e2e/mock/system-smoke.spec.js`, "background reminder sweep").

## Lifecycle audit (24 Dec)

- **The in-memory database** (`tests/helpers/fakeBackend.js`) now refuses an unknown filter instead of silently matching every row, compares `gt/gte/lt/lte` (dates as text, numbers as numbers), enforces single-column unique indexes passed as `unique: { table: ['column'] }` (409, code `23505`, like Postgres) and records each request's URL length (`state.requests[].urlLength`), so a test can catch a request that would pass Vercel's URL limit.
- **Prove a new test can fail.** A test that passes on its first run is checked by breaking the code it guards (temporarily, from a backup) and confirming it fails: done for the garage-car intake (ticket without its customer) and the maintenance loop (reset ignoring a reminded schedule).
- **New proofs:** day crew pay (`tests/myDayPay.test.js`, `tests/myDayPayAccess.test.js`, Day sim 5 in `tests/fullDaySimulation.test.js`, mock *Day crew see their own pay*), both ways a car gets on file (`tests/garageAddVehicle.test.js`, mock *finds a car the customer added in their garage*), the paint-maintenance loop (`tests/maintenanceLifecycle.test.js`).
- **The API table is guarded per operation**, not only per file: `tests/scenarioCatalog.test.js` fails when an `?operation=` is missing from its row in SCENARIOS.md.
- **Every screen is guarded too** (26 Dec): `tests/scenarioScreens.test.js` fails when a route in `src/App.jsx` has no row in the SCENARIOS.md *Screens* table, or a row names a scenario that does not exist. Add a screen → add its row and at least one scenario. Section N lists the hand-offs between screens (booking → queue → POS → sheet → finance → pay → maintenance → messages).

## Accessibility and the iPhone engine (24 Dec)

- The page walk runs axe (WCAG 2.0/2.1/2.2 A and AA) on every persona × page and fails on any critical or serious finding. The message names the element and, for contrast, the two colours and the ratio, e.g. `· at a[href$="terms"] :: … [#052699 on #08133f = 1.48:1]`.
- Desktop: `node e2e/run.mjs mock -- e2e/matrix/page-walk.spec.js --project=desktop-1440`.
- iPhone on real WebKit: put `E2E_WEBKIT=1` in front of the same command with `--project=iphone-390`. WebKit finds things Chrome does not (scroll boxes the keyboard cannot reach, a link whose only text is hidden on phones), so run both engines before calling a screen done.
- Fix the shared cause, not the page: a colour token, the shared component, or one CSS rule. Then add a static guard in `tests/` that fails on the old pattern (D-075 has three).
- A style that "does nothing" is usually outranked. Check in the browser which rules match the element before raising specificity. Sonner injects its toast styles after ours, so its overrides need `:root` in front.
- Themes: `E2E_THEME=dark` or `E2E_THEME=light` walks every page in that theme (staff screens are always light, D-077). The default walk covers staff light + customer dark only, so run both before a release.
- Group the failures of the last walk by cause: `node scripts/axe-summary.mjs`.
- The walk also fails any page that saves data just by being opened. Reads that go out as POST (RPCs, `/api` list and search actions) are listed as read-only in `e2e/fixtures/mockBackend.js` after checking their code.
- Speed: `E2E_VITALS=1 node e2e/run.mjs mock -- e2e/mock/vitals.spec.js --project=desktop-1440 --workers=1` (4x CPU, 4G) and, for the live site, `MSYS_NO_PATHCONV=1 node scripts/live-vitals.mjs` (read-only, signed-out visitor). Timings vary by machine, so they are measured, not gated; the bundle rules are gated by `tests/entryChunkBudget.test.js` (run after `npm run build`).
- SMS proof: `node --env-file=.env scripts/sms-delivery-audit.mjs [since]` reads BrandTxt's delivery report for every sent text. Only `delivered` counts as proof; `unconfirmed` (DELIVRD with done time = submit time) is what every December text shows (D-070).

## Live journeys that text the owner (24 Dec)

Both act through the real screens with each role's own QA sign-in, send real SMS **only** to `E2E_CUSTOMER_PHONE` (`.env.local`), tag what they write with `[E2E] <run id>`, and clean up after themselves through the app. The first two make no sale and no clock-in. `full-visit` makes one real sale and a same-day clock-in that it reverses (owner's go-ahead, 24 Dec).

```
E2E_JOURNEY=1 npm run e2e:local -- e2e/live/daily-operation --project=desktop-1440 --workers=1
E2E_JOURNEY=1 npm run e2e:local -- e2e/live/maintenance-visit --project=desktop-1440 --workers=1
E2E_JOURNEY=1 npm run e2e:local -- e2e/live/full-visit --project=desktop-1440 --workers=1   # irreversible: one real sale per day, see below
```

| Journey | Texts to the owner | Ends with |
|---|---|---|
| `daily-operation` | 1 "queued" per open branch (Bacoor, Batangas) | the TL cancels each ticket (no text, D-037) |
| `maintenance-visit` | waiting, in progress, final check, cancelled (4) | the Owner cancels (a detailing cancel texts the customer, G12); the maintenance schedule keeps its due date |
| `audit-trail` | none | Bacoor Branch Admin re-saves Crew One (QA, already absent) as Absent; checks the audit row. Skips itself if Crew One is not absent |
| `old-ticket-cleanup` | none | cancels queue tickets left open on earlier days (Team Lead; redo / at payment moved back by the Owner first, only when no customer can be reached). Run 24 Dec: 14 cancelled |
| `full-visit` | queued, started, final check, ready to pay, done (5) | **a real ₱250 cash sale** (no void, D-036) and +1 stamp; Crew One marked absent again. At most one per day: a re-run only re-checks. Refuses if Bacoor has real activity that day |

The maintenance journey finds the owner's enrolled car by their phone, so no plate is written in the test. Its "in progress" and "final check" go through `/api/booking-status` with the Team Lead's sign-in, because the screen first asks for clocked-in crew, which would add a real attendance day to payroll. If a run stops halfway, run it again: the Owner step also cancels any open visit an earlier run left (it finds the TL's tickets from the last 6 hours).

## Learned 25 Dec

- **A clean mocked walk is not proof; the live walk is.** The mocked walk passed every page while the live link failed 299 of 389 (D-084 to D-086), because the mock has no unread alerts, no tickets, no money and no audit rows, and only real data draws a bell badge, a lane chip count, an Entity column or a Finance amount. After a deploy run the live walk without pressing buttons: `MAX_CLICKS=0 node e2e/run.mjs vercel -- e2e/matrix/page-walk --project=desktop-1440` (about 17 min, writes nothing). To check a fix before deploying, run the same walk on a local build against the real database (`node e2e/run.mjs local -- …`, about 11 min).
- **Judge a page after it has loaded.** The axe scan runs after `settleLoading` (e2e/lib/inspect.js): a fading Refresh button and a pulsing "Loading…" line were scored as faint text (D-087). A small pulsing dot is not loading.
- **A visible word is part of the name.** A control's `aria-label` must contain the words on it ("9+", "XL", an amount). Put the extra words in visually hidden text (`sr-only`) or in the label, not instead of the text.
- **A deploy is one archive.** `npx vercel deploy --prod --yes --archive=tgz`, with `.vercelignore` keeping out `e2e`, `docs`, `graphify-out` and notes. A plain deploy uploaded 1.7 GB and hit the free plan's 5,000-files-a-day limit.
- **Never count an element straight after opening a dialog.** `locator.count()` answers at once, before the dialog has drawn, so a fold-out section looked absent and was not opened (the Team Lead cancel journey failed once in 99). Wait for what you expect (`expect(a.or(b).first()).toBeVisible()`), then decide. Fixed in `e2e/pages/QueuePage.js` `cancelTicket`.
- **Fix input rules at the shared helper.** The phone check (D-004), full-width plates (D-009), a body that is not JSON (D-006) and raw errors on the public queue (D-011) were each one helper used by many screens or endpoints. One test per helper covers them all.
- **Runs on 25 Dec, after these fixes:** unit 3,360 pass / 0 fail / 1 to-do (D-055, needs a migration) · lint clean · build OK · desktop page walk 215/215, 0 axe critical/serious · whole-system mock desktop + iPhone 158/158 (before the fixes) and desktop 98/99 after them (the one failure was the race above; 6/6 on repeat after the fix).
- **Tap targets follow the real WCAG 2.5.8 rule now** (`e2e/lib/targetSize.js`, unit-tested): under 24×24 fails only if it is not a link inside a sentence and a 24 px circle on it touches another target. The walk lists each failing target by name and size in COVERAGE.md, so it can be fixed from the report. `e2e/mock/phone-targets.spec.js` plants two crowded buttons to prove the rule still catches them, because a report of zero is only worth something if the check can fail.
- **Measure after animations.** The walk flagged the queue count chips at 28×22 because they were still scaling in. `measure()` and the axe scan now share `settleAnimations()` (finite animations, at most 2 s).
- **A fixed banner needs room reserved under the page.** With the cookie banner up, the last links on a phone could not be scrolled clear of it. The banner now sets `--cookie-consent-h` and the page pads its bottom by that much (checked on iPhone Chromium and WebKit).
- **Padding is not enough when the page is too short to scroll.** The QA Switch covered "I received this" on a short Payslips page (D-071): extra bottom padding never moves content that does not scroll. A floating control needs its own strip that the page cannot reach: the Team Lead floor layout pads inside its fixed-height shell, other pages pad the body. Tests check both layouts and that the window does not gain a stray scroll.
- **Delete dead code by its callers, then let lint finish the job.** Removing `buildBacoorDailyReport` (D-029) left `expenseCountsOnDailyClose` with no caller; lint found it through a now-unused test import. Before deleting a test block, check whether it also covered a live function (here it did not: the function had no other caller and was removed too).
- **Keep guard tests' exact wording when refactoring.** A security test looks for the literal `if (!isDemoLoginVisible()) return null` in the QA Switch (it must never draw on hakumautocare.com). Rewriting the early return failed it; the line was put back as written.
- **A gate is only a gate if its key is not in the code.** The QA key for one-click sign-in sat in `src/lib/demoLogin.js` for six weeks, so the "locked" Vercel route opened for anyone who read the page source. The existing tests checked the *host rule*, not whether the key was readable. `npm run probe:envs` now looks for it in the live JavaScript, and `tests/demoKeyPrivate.test.js` fails if any 43-character token in `src/`, `api/` or `public/` hashes to a retired key. When you add a secret-like constant, ask what a visitor can download.
- **Test the host rule under the real host name.** Playwright answers for `https://www.hakumautocare.com` and a `*.vercel.app` name from the local build (`e2e/mock/environments.spec.js`), so the app's own host check runs for real. Prove such a test can fail by pointing the "main" test at a `.vercel.app` name once.
- **A run that dies at the start with `ENOTEMPTY` (results folder), or fails mass-wise with `ERR_CONNECTION_REFUSED`, is the test harness, not the app.** On 25 Dec a crashed first run left an orphaned `vite preview` on port 4174 (OneDrive also held the old results folder); the second run reused it, it vanished mid-run and 94 tests failed. Check with `netstat -ano | grep :4174`, stop only the process you started, run with `E2E_OUT=e2e/.output/<name>` so a run has its own results folder, and count a run only if the log has 0 `ERR_CONNECTION_REFUSED`. Clean run after the fix: whole mock suite, desktop + iPhone, 165 passed / 23 skipped / 0 failed.

## Frontend RLS checks and real-data proofs (27 Dec)

- **Does any screen hit an RLS or permission error?** Two checks, both read-only, both with the Supabase token file (never printed):
  - `node scripts/qa/frontend-write-policy-audit.mjs` scans `src/` (public pages skipped) for every `.from('x')` write, read and `.rpc('x')`, and checks each against production: the table rights of `authenticated` (column rights count), an INSERT / UPDATE / DELETE / SELECT policy where the write needs one (upsert = insert + update; update, delete and read-back also need SELECT), RLS on, the function exists and may be run. 27 Dec: 53 written tables, 84 read, 53 functions (wrapper calls such as `rpc('save_daily_sheet')` and `page('finance_daily_pl')` included); one finding, D-094, listed in `KNOWN` until its migration is applied. Exit 1 on any finding not listed in its `KNOWN` map.
  - `node scripts/db-rls-error-scan.mjs 24` reads the last 24 h of production logs: Postgres 42501 / 42P17 / 42883 and data-API 401/403. It separates my own tooling (Management API SQL, node scripts and the anon-refusal probe) from browsers, prints the browser traffic volume so "0 errors" can be weighed, and lists statement timeouts separately (load, not RLS). 27 Dec: 92,392 browser data calls, 0 app RLS errors.
- **The silent trap.** An update or delete that RLS hides changes 0 rows with no error. Read the row back (`.select('id')`) and treat 0 rows as "Nothing was saved" (`src/lib/checkedWrite.js`). A mock test proves it by answering the PATCH with 200 and `[]` (`e2e/mock/inquiry-answer.spec.js`).
- **Mock journeys need the `backend` fixture.** A mock or live spec that does not take `backend` is not signed in: it lands on the sign-in page. Ask for it even when the test does not read it.
- **Dashboard numbers vs their data (J27).** `e2e/live/dashboard-numbers.spec.js` (live, read-only): the Owner's Floor Insight Gross sales, Net sales and Transactions equal the `sales` rows summed independently with the same account, and `daily_sales_summary` agrees. Use a fixed past range for a real sample: this month had 4 sales, 1 Sep-30 Nov had 2,014 with refunds and discounts. Set `timezoneId: 'Asia/Manila'`: the screen computes dates in the browser's time zone.
- **A first-run pass is suspect.** A new spec that passes at once is broken on purpose once (for example a wrong expected slug) to see it go red, then restored.
- **Native form limits come first.** An input with `max=100` makes the browser refuse the form before the app's own check, so test `validity.rangeOverflow` and "no write", not the app's toast.

## Gate check on the working tree (28 Dec, evening)
With the `e2e/` restructure (the old `system-playwright/` folder, now `e2e/mock`, `e2e/fixtures`, `e2e/run.mjs`) still uncommitted, every gate was re-run and is green: `npm test` 3,637 of 3,637 · `npx eslint .` 0 problems · `npm run build` exit 0 (60 route shells) · `npm run archify:check` exit 0 (14 diagrams valid, platform HTML provenance verified) · `node e2e/run.mjs mock -- e2e/mock --project=desktop-1440` 117 passed, 0 failed, 12 skipped on purpose (4 phone-only tests, and the 8 speed-budget tests that need E2E_VITALS=1) · `graphify update .` 14,090 nodes. Not re-run here: the iPhone/WebKit mock project, the page walk and the live checks (nothing in screens or the database changed this session).

## Decisions applied and re-checked (28 Dec, late)
You said to apply the decisions, so Claude's recommended answers were built, each test-first (the new test failed before the change):
- **B-003 quiet bell** (`tests/ownerBellQuiet.test.js`, 14 checks): the Owner and assistant owners no longer get floor-step alerts; money and exceptions still reach them. Three older tests that pinned the noisy list were corrected (`notifyBooking`, `notificationRecipients`, `customerNotificationsFlow`). The live bell check `e2e/live/status-notices.spec.js` reads the same rule, so it follows the change without edits.
- **B-004 booking reminders by text** (`tests/bookingReminderSms.test.js`, 8 checks, runs the real server code against the local fake of Supabase; BusyBee is a stand-in, so **no text was sent**). One older mock test needed the new `customers` read added to its fake database.
- **B-002 team login** (`e2e/mock/login-empty-fields.spec.js`, 2 checks): our own "Enter your password." message instead of the browser bubble. Customer `/signin` is left alone on purpose (its empty-password step is a real set-up flow).
- **Closed by decision, no code:** B-001 (staff dark theme: not built), D-045 (no mass invite text), D-051 (keep the 2 seed sheets; K12 re-run read-only: 611 sheets, only those 2 differ).
- **Live checks, read-only, 28 Dec:** `node scripts/db-rls-error-scan.mjs 24` (75,760 browser requests, 0 permission errors) and `node scripts/qa/frontend-write-policy-audit.mjs` (85 reads, 55 functions, 0 unexpected).
- **Gates:** `npm test` 3,660 of 3,660 · `npx eslint .` 0 problems · `npm run archify:check` exit 0 (status-notices diagram re-delivered, browser check and visual check pass) · mock suite desktop-1440 + iphone-390: 197 passed, 0 failed, 24 skipped on purpose.
- **Page walk (a page changed):** desktop-1440 220 passed, iPhone-390 on WebKit 220 passed, 0 axe critical or serious. `npm run build` exit 0.
- **Trap found while doing it:** several tracked files use Windows line endings (CRLF), so a text replace that looks for "\n" silently misses. Normalise, edit, restore (the edit scripts did).

## BusyBee balance, delivery and CI (29 Dec, afternoon)
- **Balance and API:** `busybeeBalance()` with the production key returns ErrorCode 0 and PHP691.50; `/api/v2/SenderId` shows HAKUM active and approved. The Owner's card shows it (live spec `e2e/live/busybee-balance.spec.js`, 1 of 1 on the deployed build).
- **Delivery (D-070):** the same 53 texts since 28 Dec were read back from BrandTxt with `scripts/sms-delivery-audit.mjs`: 1 confirmed, 52 stamped DELIVRD the same second (unconfirmed). The owner's handset received none. New: the card says so on screen (`server/smsDeliveryHealth.mjs`; unit `tests/smsDeliveryHealth.test.js`, 8 checks, red before; mock `e2e/mock/busybee-delivery-note.spec.js`, desktop and iPhone, 6 of 6).
- **Gates before the deploy:** `npm test` 3,657 of 3,657 · `npx eslint .` 0 · `npm run build` exit 0 · bundle secret scan clean.
- **CI removed at the owner's request:** `.github/workflows/ci.yml` and `tests/ciWorkflowContract.test.js` are gone, so the Unit and E2E rows above no longer say "CI blocks"; the same gates run locally before every push (WORKFLOW.md).

## Push and in-app notices: tap → right page (29 Dec, afternoon)
- **Read-only probes on production:** `scripts/probe-notification-reachability.mjs`: 0 delivered-but-blocked pairs (every stored link opens for the person who got it). `scripts/probe-notification-links.mjs`: every stored link resolves inside the app, but the script then stops because it still reads a `notifications` table that no longer exists (the old table was dropped); left as is, noted here.
- **Tap proof, new:** `e2e/mock/notification-click-redirects.spec.js` (desktop and iPhone, 6 of 6): a customer's "Ready for payment" opens `/account/queue` and is marked read; a Team Lead's floor notice opens the queue board; notices carrying `https://…` or `//host` links stay inside the app. These passed the first time, so they lock existing behaviour; no bug was found there.
- **Push on the phone:** the service worker tap (navigate, then message, then open a window; outside links refused) is already proven by `tests/pushSwClick.test.js`. The real handset check stays manual (G10).
- **Push opt-in gap (D-053), changed:** only the Owner (3 devices) and 2 customers have push on. Staff were never asked. Staff screens now ask once per device (`e2e/mock/staff-push-prompt.spec.js`, red before, green after): asked when the browser can take push and permission is undecided; "Not now" is remembered; a subscribed device is never asked; iPhone Safari outside the Home Screen app shows install guidance instead.

## Live read-only run on the Vercel link and the main domain (29-30 Dec)
Build `index-DEM8dPoj.js` (deploy `hakumauto-qvo5mgj2p`), both addresses, `npm run probe:envs` PASS.
- **Vercel link, signed in, every role and branch, no button presses** (`MAX_CLICKS=0`, 2 workers, desktop-1440): page walk, tab walk (232 passed, 148 skipped where a page has no tabs, 0 failed), accounts, dashboard numbers. The only failures: the public queue page `/queue/:branch` (D-088, parked by the owner rule) and one stale expectation in `e2e/live/dashboard-numbers.spec.js`.
- **The stale expectation:** the live spec still said an assistant owner is refused the Owner dashboard. The 28 Dec decision lets an assistant owner see Floor Insight while `kpi_all` is on (`tests/rbacMatrix.test.js`), and the live screen does. The spec and J27 now say so; the "refused when the grant is off" case stays proven in the unit test. Not a product bug.
- **Main domain, signed out:** `node e2e/run.mjs prod -- e2e/matrix/page-walk.spec.js -g Guest` on desktop and iPhone: 25 passed, 3 failed, all three the parked public queue pages (D-088, same findings as the Vercel link). Plain HTTP: 15 public routes 200 in under 0.5 s, protected APIs answer 401 without a sign-in, security headers present (HSTS, CSP, frame deny, nosniff). Signed-in checks on the main domain still need you to sign in once (K10).
- **Production logs, 3 h:** 13,409 browser data requests, 0 permission or RLS errors, 0 statement timeouts. `frontend-write-policy-audit`: 85 reads, 55 functions, 0 unexpected.
- **Test fixtures:** the one-time "Enable alerts" question (D-053) covered the bell on desktop Safari in the cross-browser run, so test devices now start with it answered (`pushPrompt: 'seen'` in `e2e/fixtures/mockBackend.js`, and `live.js`); only `staff-push-prompt.spec.js` asks for it. Real staff see it once per device, which is the point.
- **Not run:** Firefox (the Playwright Firefox download is missing on this PC after an update; installing it is a download, so not done without a yes). The POS voice test failed twice under heavy parallel load and passed 6 of 6 in a repeat run and in every normal run; watch it, no cause found.

## Speed found and fixed, 30 Dec (D-118, D-119)
- **Method (diagnose before fixing):** the live journey records how long each status tap takes (`timingsMs` in the journey JSON). 29-30 Dec: 4-10 s per tap. Hypothesis 1, the text (BusyBee ~5 s): deferred it (D-118), taps stayed 6-10 s, so not the cause. Hypothesis 2, distance: `x-vercel-id` read `sin1::iad1` and Supabase reports `ap-northeast-2`, so each database call crossed the Pacific twice. Pinned the functions to `icn1` (D-119): taps 0.6-1.5 s.
- **After:** `e2e/live/status-notices` + `maintenance-visit` on the Vercel link: 8 of 8, 1.1 min (was 7 of 8 and 2.1-2.4 min, the failure being the 6 s API timeout in the maintenance step). 5 car-wash texts and the detailing texts `sent` and logged.
- **Gates:** `npm test` 3,670 · lint 0 · build · secret scan · `npm run archify:check` (new diagram `alerts-and-tap.workflow`) · full mocked suite desktop + iPhone 213 passed, 0 failed · Firefox and WebKit 6 of 6 each (Firefox installed with your yes).
- **Full live read-only walk on the Seoul build (30 Dec, Vercel link, every role and branch, `MAX_CLICKS=0`):** 653 passed, 1 failed, 149 skipped, 36 min. The one failure is the parked public queue page `/queue/:branch` for a signed-out guest (D-088, landing-page rule). Nothing else failed.

## Owner steps crossed off or reduced, 30 Dec
- ~~Send BrandTxt the delivery email (D-070)~~ **sent by you**. Second email, how we use the API and why: `docs/OPS/brandtxt-api-use-and-purpose.md` (every claim checked against `server/busybee.mjs`, the text code and `sms_events`). Now waiting on BrandTxt; the diagram `docs/architecture/sms-api-use.workflow.html` shows the whole path.
- ~~Imus pin (D-038)~~ **skipped by your word**; D-038 closed as decided. E06 now means Dasmariñas only.
- What is left is only what needs a person, a phone, a dashboard or real money: D-053 (staff tap Allow), D-007 (Supabase sign-up switch), A04, G10, G15, K10, K13 (phones), D10, D16, E06, F06, H10, I12, I14 (real sale, clock-in, reminder jobs, invites, each with your yes), and the public-page items D-076, D-088, K08 (owner rule: only on your word).

## 31 Dec 2026: real-data journey, auth switch, review
- **Owner's go-ahead (31 Dec): "all kinds of testing, even with real data".** Ran `e2e/live/full-visit` on the Vercel link (Bacoor, owner's test car, Crew One): clock-in override, queue, wash, send to payment, **real ₱250 cash sale**, one stamp, Daily Sheet read only, void asked and approved by the Owner, car back to queue, ticket cancelled, Crew One absent again. 10 of 11 steps passed. Read back after: the sale is `voided`, the booking `cancelled`, no open ticket at Bacoor, all 6 texts went to the owner's number (checked from `sms_events`, head and tail digits only).
- The 11th step failed on a **test bug, not a product bug**: `smsAll()` in `e2e/lib/verify.js` did not select `phone`, so "every text went to the owner's number" compared an empty value. Fixed (the helper now selects `phone`).
- **D-007 closed:** Supabase open sign-up is off (`node scripts/probe-auth-signup.mjs`: config `disable_signup=true`, one anonymous attempt refused 422).
- **API auth audit:** `node scripts/audit-api-auth.mjs` 45 handlers, 0 unauthenticated, 0 unscoped.
- **Architecture, efficiency and frontend review:** `docs/architecture-review-2026-12-31.md` (measured; the 22 Nov review is kept).
- **D-053 corrected:** 1 of 46 active staff has push (the Owner, 3 devices); "3 of 46" counted devices. Message to send: `docs/OPS/staff-turn-on-alerts.md`.

## 31 Dec 2026 (evening): public queue page, readiness run
- **D-088 fixed and proven live:** aria-only changes on the public queue page (`tests/liveA11yFindings.test.js`); live guest page walk on the Vercel link, desktop and iPhone: 28 of 28. This replaces the old test that kept the page untouched; the owner allowed non-design changes to public pages on 31 Dec. No mocked seam reproduced the finding (it only shows with live queue data), so red was proven live (3 findings on 30 Dec) and green live after the deploy.
- **F06 covered:** `scripts/probe-qa-footprint.mjs` (12 QA accounts, 0 rows in payroll lines, payslips, sheet pay lines, pay packages, crew KPI).
- **New: `npm run ready`** (`scripts/ready.mjs`, `scripts/qa/readiness.mjs`, `tests/readinessRun.test.js`): GO / NO-GO from six read-only production probes; `-- --full` adds unit tests, lint, build and the secret scan. First run 31 Dec: GO, 6 of 6.
- **The next prompt no longer stalls** when only human steps are left (`tests/nextSteps.test.js`).
- Plan, definition of ready, access wanted and the fixed prompt: `docs/system/PLAN.md`. Human-only steps: `docs/system/OWNER-CHECKLIST.md`.
- **Decisions closed 31 Dec:** I14 (claiming a car never credits earlier visits) is guarded by `tests/garageClaimNoHistoryCredit.test.js` (3 checks, a characterization of `server/customerPortal.mjs`, so it passed first time); I12 covered by `tests/customerAccountLifecycle.test.js`; K08 and D-076 decided as accepted for launch. D16 stays with the owner: a read-only look at production shows Finance totals come from the views `daily_sales_summary` and `finance_daily_pl`, so hiding sample rows is a database change, not a screen filter.

## 31 Dec 2026 (night): a whole day, many people at once
- **Whole day, live, Batangas:** `e2e/live/full-day.spec.js` 14 of 14 (clock-in, queue, wash, POS cash, five texts, Daily Sheet submit, Owner approve, Finance roll-ups and five tabs, My pay, Investor, ten admin pages, audit trail, then reopen, void and clean-up). With `E2E_RACE=1` the same run 14 of 14 with four simultaneous payments: 1 sale, 3 refused. Command in the file header. Eight test sales across the runs, all voided; one returned sheet kept as the audit trail; QA crew rows left as absent.
- **Dasmariñas first:** the sale failed with "Invalid branch" because the branch is not active (coming soon). Fixed the message only (D-121, `tests/posChargeErrorMessage.test.js`); the refusal is right.
- **Clock-in rules:** `node scripts/prove-clock-in.mjs` (always rolled back; 12 of 12 at Dasmariñas, no row, no bell left behind).
- **Concurrency:** `node scripts/prove-concurrency.mjs`: 20 queue numbers at once = 1 to 20 (a made-up branch and the year 2099, so no real counter moves); 8 simultaneous clock-ins = 1 row (removed after); read burst 90 requests slowest 1.8 s. Bigger bursts: 360 reads slowest 5.3 s (once 14 s, D-120), 630 reads slowest 6.3 s, 0 errors; logs show no timeout and no permission error.
- **Harness fix:** `scripts/db-load-burst.mjs` now stops when a sign-in is refused; before, a sign-in rate limit looked like 320 "permission denied" database errors.
- **Found by `npm run ready`:** after the whole-day runs the QA crew had a pay line on the returned sheet and KPI rows, so F06 went red (the guard works). `scripts/clean-test-day.mjs` (guarded SQL, `tests/cleanTestDay.test.js`) removes exactly those rows; F06 is green again. Run it after every `full-day` run.

## 31 Dec 2026 (afternoon): a full gap scan, and three server holes closed
- **What was compared:** 112 routes (all walked per role by `e2e/matrix/page-walk.spec.js`), 13 personas (every role in `src/auth/permissions.js`, per branch on live runs), 126 database functions, 101 tables, 14 views, 6 storage buckets, 88 server modules and 204 `src/lib` modules, against every unit, mocked and live test.
- **Every database function called as the wrong person:** `node scripts/prove-rpc-guards.mjs` (one transaction, always rolled back) found D-122 (a Branch Admin could archive another branch and switch a coming-soon branch on), D-123 (a customer could write audit rows) and D-124 (a stock function anyone could run). Fixed by `20261231120000_rpc_role_guards.sql`, applied to production, then 27 of 27 and nothing saved.
- **Who reads customer phones:** the owner decided the list stays shared (customers visit any branch). `node scripts/prove-customer-reads.mjs` checks every role against it (22 of 22, rolled back).
- **New unit tests (evening):** `tests/branchHoursAndClock.test.js` (12) and `tests/publicServerHandlers.test.js` (16) cover modules that had none; the shared fake backend (`tests/helpers/fakeBackend.js`) now answers sign-in tokens, RPCs and single-row inserts.
- **Dead database code (B-007):** `tests/deadDbObjectsDrop.test.js` plus a guarded migration and undo script, rehearsed on production in a rolled-back transaction, then applied with the owner's yes (31 Dec). The guard proof and ready still pass.
- **Data model:** `docs/architecture/core-data.erd.html` draws how the 18 core tables link, read from production.
- **The screen saves nothing else reached:** `node scripts/prove-flow-contracts.mjs` ran 11 functions no unit, mocked or live test touched, as the right person: 16 of 16 after fixing D-126 (crew could use up a customer's referral reward).
- **Gaps still open after the scan:** `docs/system/COVERAGE-GAPS.md`.
- **The same saves pressed in the browser (B-006, evening):** `e2e/mock/screen-saves.spec.js`, 9 mocked tests covering all 11 calls. Each test serves its own rows, catches its own call, and fails on any other write. Swapping one argument in the stock transfer made it go red, so the checks bite. Run one with `node e2e/run.mjs mock -- --project=desktop-1440 e2e/mock/screen-saves.spec.js`.
- **Whole-system diagrams:** `docs/architecture/README.md`, section Whole system (every page by role, a customer's visit, how data moves, who may press which save button).
