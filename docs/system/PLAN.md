# Plan to finish: ready for use, reliable, easy to maintain

Written 31 Dec 2026. One page to answer "what is left, in what order, who does it, and how do we know it is done". Day-to-day detail stays in `NEXT.md` (generated) and the trackers; the human steps are in `OWNER-CHECKLIST.md`.

## 1. Where we are (measured 31 Dec)
| | |
|---|---|
| Unit tests | 3,694, all pass · lint 0 · build ok · no secret in the bundle |
| Mocked browser suite | 213 passed, 0 failed (desktop + iPhone) · WebKit 6 of 6 · Firefox 6 of 6 |
| Live, Vercel link, every role and branch, read-only | 653 passed; the one failure (public queue page) is fixed and proven (guest walk 28 of 28) |
| Live journeys | status taps 0.6–1.5 s (was 4–10 s, D-119) · 8 of 8 · a real paid visit sale → void → books back (D10) |
| Both addresses | same build; functions run in Seoul next to the database; open sign-up off; 0 unauthenticated API handlers |
| Trackers | 307 closed, 11 need a person, 0 for me |

**Honest limits:** a text reaching a real handset is unproven (D-070, BrandTxt); staff push is 1 of 46 people enrolled (D-053); the main domain has not been walked signed-in (K10); nothing has run on a second database, so destructive paths (reminder jobs, migrations) are only ever tested read-only or rolled back.

## 2. Definition of "ready for use" (the gate)
Ready means all of these are true on the same day. `npm run ready -- --full` checks the first five by itself.

1. `npm run ready` is **GO** (both addresses same build, sign-up off, no open API handler, QA out of money, no RLS errors in 24 h of traffic, every screen write has a grant and a policy).
2. `npm test`, `npx eslint .`, `npm run build`, bundle secret scan: all clean.
3. Live read-only walk (page walk + tab walk + accounts + numbers) on the Vercel link: 0 failures.
4. Live journeys (`status-notices`, `maintenance-visit`) pass and a status tap takes under 2 s.
5. Production logs: 0 RLS, permission or timeout errors in the last 24 h.
6. **People checks** (OWNER-CHECKLIST A1–A5): staff alerts on for at least the Team Lead and Branch Admin of each open branch; one test car seen on real phones; the main domain walked signed-in.
7. **Text delivery** (D-070): either BrandTxt confirms handsets receive texts, or the shop agrees to run with SMS marked "unconfirmed" and rely on the app notice and push. The app already shows the real state to the Owner (amber card).

Today: 1–5 are met. 6–7 wait for you. So the system is **usable now**; what it cannot yet promise is that a customer's SMS arrives.

## 3. The path, in order
| Step | Who | What | Done when |
|---|---|---|---|
| 0 | me | Done 31 Dec: region, background text, auth switch, QA footprint, public-page aria, readiness runner | pushed to `main`, live |
| 1 | you | OWNER-CHECKLIST A1–A5 (about 1 hour) | rows ticked; I verify each from the database |
| 2 | me | After each tick: run the matching read-only proof, write it into TESTING.md, close the row | tracker shows 0 for you except decisions |
| 3 | you | Decision 7 only (B8 and B9 were decided 31 Dec, see the checklist). Say "hide" and I write a migration for the Finance views with its undo, test it, apply it | Finance totals show real trading only |
| 4 | me | **Weekly:** `npm run ready -- --full` + live read-only walk on the Vercel link + signed-in walk on the main domain | all green, recorded in TESTING.md |
| 5 | me | **Monthly:** re-run the architecture review; with your yes, drop the unused indexes and merge the 3 duplicate policies | advisors show 0 unused/duplicate |
| 6 | optional, recommended | A **staging copy** (see section 5) so reminder jobs, clock-ins, migrations and bulk sends can be tried for real | H10 covered |

## 4. Why it will not break, and stays easy to maintain
**Guards that already fail the build or the run when something drifts** (each has its own test): the entry bundle budget · long-cache headers on built files · every API handler authenticated or scoped · every screen write has a grant and a policy · the write-module ratchet (`checkedWrite`) · the status table matches the code · scenarios must cite a real test · tracker format · the function region is Seoul · sign-up stays off · QA accounts stay out of money.

**How a change moves** (unchanged, `WORKFLOW.md`): failing test first → smallest fix at the shared cause → gates → docs → `npm run next`. Push straight to `main` (owner rule). Before every push: `git fetch`, pull if the remote moved, no AI trailer.

**Maintainability backlog, in order** (none urgent, details in `docs/architecture-review-2026-12-31.md`):
1. Split the four 2,000+ line screens (POS, Operations pages, Booking board, Notifications), one panel at a time, only together with a change on that screen, with the existing mock and live tests as the safety net.
2. Read `app_settings` once per notification instead of three times (about 30 ms; only if taps slow again).
3. Add `@vercel/functions` if the background-text hook ever needs to be first-party (watch the unconfirmed-text count, which would show it).

**Rollback:** the region and the background text each revert with one commit (see the review). Database changes keep their undo under `scripts/rollback/`.

## 5. Access and tools that would let me test better
| Need | Why | You | Risk |
|---|---|---|---|
| **Signed-in session on the main domain** (`npm run e2e:signin`, once) | I can walk the real domain, not only the same build on the Vercel link | 3 min | none; the session stays on your PC |
| **A staging database** (second free Supabase project, plus a preview env) | Lets me run the things that are never run on production: reminder jobs that text every due customer, bulk sends, clock-in and payroll runs, migrations with their undo, deliberate failure and load tests, with real-shaped data. Production stays read-only for me. | your yes to create it (your org is on the Free plan; I need to confirm a second project is allowed) | the staging texts go to a fake number; costs nothing on Free |
| **Two real phones** (iPhone + Android) for 30 minutes | the only way to prove push and SMS reach a handset | you | none |
| A BrandTxt sandbox or delivery webhook, if they offer one | proves delivery without a human watching | ask them in the email thread | none |
| **Not needed, and I will not ask:** switching off a security control on the main domain so my tests can sign in there. The Vercel link is the same code and the same database, so a bypass on the real domain adds risk and no coverage. | | | |

## 6. Better workflow (what changed, what to keep doing)
1. **One health command.** `npm run ready` (1–2 min, read-only) starts and ends every session, so "does it still work" is a fact, not a feeling; `-- --full` before a release.
2. **The next prompt can no longer stall.** When only phone and dashboard steps remain, the generated prompt is a *health session* (fetch, ready, fix what turned red, live walk, docs) instead of asking you for an answer nobody can give. It asks for a decision only when a decision is really open.
3. **Humans have one page.** `OWNER-CHECKLIST.md`: what, how long, what I do after. Everything else is mine.
4. **Cadence.** Every change: the gates. Every day you use it: `npm run ready`. Every week: full ready + live walks. Every release: add the journeys and the device check.
5. **Limits on loops** (already in WORKFLOW): two failed attempts then park with `blocked: tried A, B`; no repeat run on unchanged code; one question per reply, never repeated.

## 7. The prompt to paste each time
Normally paste what `NEXT.md` section 4 says (it is chosen for you). If you want one fixed line that always works:

```text
Fetch origin and pull if it moved. Follow docs/system/WORKFLOW.md and docs/system/PLAN.md: run npm run ready, sort any new INBOX lines, take the top item in NEXT.md, prove it with a failing test first, fix it at the shared cause, run the gates, push straight to main (no AI trailer), update the docs, graphify and archify, then finish with npm run next. Decide without asking me; stop only for something that needs my phone, my dashboard, my money or my yes. Finish with Done, Not done or not proven, Next steps, at most one question.
```
