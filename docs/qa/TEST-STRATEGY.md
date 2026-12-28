# Test strategy — fast, no repeats, never stuck

One command: `npm run verify` (see `scripts/verify.mjs`). Re-running with no code change takes under a second.

## Layers — each proves something the others cannot
| Layer | Proves | Run it when | Cost |
|---|---|---|---|
| `verify` (fast) | Changed files lint clean and the unit tests that mention them pass | After every edit | ~10 s, 0.8 s if unchanged |
| `verify unit` | Whole rule suite (money, queue, payroll, roles, SQL contract text) | Before you say "done" | ~2 min |
| `tests/fullDaySimulation.test.js` | One whole shop day adds up to the peso across clock-in, tickets, POS, sheet, roll-ups | Part of unit; read first when money looks off | seconds |
| `tests/customerNotificationsFlow.test.js` | The real notify code against a fake database and fake SMS provider: what the customer and staff receive for every status and every mute / opt-out / failure | Part of unit; run alone after touching `server/notifyBooking.mjs`, `busybee.mjs` or templates | ~2 s |
| `tests/customerSmsContent.test.js` | Every customer SMS is plain ASCII and one segment | Part of unit | ~1 s |
| `tests/dayEdgeScenarios.test.js` | Manila midnight, centavos, split tender, cash advances, over/short, and 600 random days where every screen's total must agree | Part of unit; read first when money looks wrong | ~1 s |
| `verify flow` | The shop-day screens on desktop and phone: clock-in, customer tracker and alerts, TL ticket to payment, POS, Daily Sheet, approval hand-off, **Finance Home / Sales / Reports / Profit and loss / Daily sheets with screenshots** | Before a release, or after touching `src/pages`, `src/queue`, fixtures | ~10 min |
| `verify ui` | Owner / Assistant Super Admin / Branch Admin layouts: 3 roles x 8 widths x 8 pages, scripted backend | Only when `src/layouts`, `styles`, `components`, `pages` change (auto-skipped otherwise) | ~10 min |
| Role walk (`playwright.rolewalk.config.js`, `ROLE_WALK=<role>`) | Every page and button per role, no crashes, named controls | Before a release or after a nav/permission change; one role at a time | 6–8 min per role |
| Live / staging runs | The real database, RLS, SMS, push, real devices | Only on a **staging** database (D1) | blocked today |

## Do not repeat
- Do not run the role walk to check a copy or logic change: unit tests cover it.
- Do not re-run `unit` after a docs-only change: `verify` reports "unchanged since last green".
- Do not run the walk for all 12 roles together; run the role whose pages you touched.
- Do not run any `e2e:*` script against the live Supabase project; production is the only database. They wait for staging.
- Screenshots are for judging layout once per UI change, not for re-checking logic.

## Never stuck
- Every step has a hard time limit and ends as PASS, FAIL or TIMEOUT. Output goes to `node_modules/.cache/verify/<step>.log`, so a long run cannot flood or hang the session.
- Size the limit to the run (a 45-page walk takes 6–8 min; D-025 was a limit that was too short).
- Do not edit `src/**` while a browser run is in progress (hot reload corrupts it).
- One heavy browser run at a time against the one dev server.
- Stop only processes you started, by PID.

## Gaps are listed, not hidden
`verify` prints source files you changed that **no unit test mentions**. Treat that list as the next tests to write.

## Writing a new scenario (so the next one is quick)

1. Rule or text problem → unit test in `tests/`. If it needs the server notify code, copy a case from `customerNotificationsFlow.test.js` and use `tests/helpers/fakeBackend.js`.
2. Screen problem → add a scenario name in `system-playwright/fixtures/app.js` (handlers go **before** the `blockedMutation` check; answer GET and HEAD; add `access-control-expose-headers: content-range` when the screen reads a count), then a test in `whole-system.spec.js` that **destructures `backend`** (otherwise no routes are installed) and ends with `expect(backend.writeCalls).toEqual([])`.
3. Write the expected numbers by hand from the sales you seeded, never read them back from the code under test.
4. Check a new test is not vacuous: break the code or the expected value once, see it fail, put it back.
5. "Visible" is not "usable": for popovers and menus also assert the element is topmost (`document.elementFromPoint`), and open the screenshot.
