# Workflow: test, fix, build, document, decide

How every change to Hakum moves from "someone noticed something" to "it is live and documented", and how each working session ends with a clear next step. One page; the details live in the files it links.

This loop is also packaged as a portable skill, `reliable-system-workflow` (master copy in `Documents/workflow`, installed in `~/.claude/skills`), with templates and dependency-free scripts for other projects. This page holds Hakum's own commands and rules; where the two differ, this page wins. `workflow.config.json` lets the skill's scripts (`next.mjs`, `probe.mjs`, `check-trackers.mjs`, `find-orphans.mjs`) run here.

## The files

| File | Holds | Who writes it |
|---|---|---|
| [INBOX.md](INBOX.md) | Requests in plain words, not yet sorted | You (anyone), any time |
| [DEFECTS.md](DEFECTS.md) | Something is **broken** (D-xxx), with the test that proves it and its status | Claude, from the inbox or a failing test |
| [BACKLOG.md](BACKLOG.md) | Something to **build or redesign**: missing button, missing step, redesign, feature (B-xxx) | Claude, from the inbox, walks or review |
| [SCENARIOS.md](SCENARIOS.md) | What must be **proven** for the system to be trusted (A01…K19), and what proves it | Claude |
| [TESTING.md](TESTING.md) | How to run every test and what each run taught | Claude |
| [PLAN.md](PLAN.md) | The path to "ready for use": the definition of ready, the order of work, access wanted, the fixed prompt | Claude, when the state changes |
| [OWNER-CHECKLIST.md](OWNER-CHECKLIST.md) | **Only what a person must do** (phones, dashboards, on-site, decisions), with time and what Claude does after | Claude |
| [NEXT.md](NEXT.md) | **Generated** by `npm run next`: the current next steps, grouped by who must act | never by hand |
| [COVERAGE.md](COVERAGE.md), [ROUTES.md](ROUTES.md), [pages/](pages/) | **Generated** by `npm run e2e:docs`: every page, who can open it, every control on it, last walk result | never by hand |
| [SCRIPTS.md](SCRIPTS.md) | **Generated** by `npm run docs:scripts`: every script, routine / helper / one-off, and what it does (B-010) | Claude, after adding or removing a script |
| [UX-SCAN-2027-01-01.md](UX-SCAN-2027-01-01.md) | The whole-system UX scan (every route, tab, role and device; 303 findings, reports in `ux-scan-2027-01-01/`) and the **completion plan**: defects D-133 to D-155, then packages B-011 to B-030 in four phases | Claude, marking each finding fixed or dropped as its item closes |
| [ENVIRONMENTS.md](ENVIRONMENTS.md) | The main domain vs the Vercel test link: what each shows, how each is tested, what is open | Claude, after every probe or deploy |
| [DATABASE.md](DATABASE.md) | Database health: advisors, duplicates, indexes, policy speed, how to re-check | Claude, after a database check or migration |
| [FLOWS.md](FLOWS.md), [FINANCE.md](FINANCE.md), [DEVICE-CHECK.md](DEVICE-CHECK.md) | How the shop day, the money and real-device checks work | Claude, when the behaviour changes |

Screenshots stay out of git, in `C:\Users\jcuad\hakum-test-gallery\<date>-<target>\` (each walk adds an `index.html`).

## The loop (every item, every time)

0. **Sync and health.** `git fetch origin` (pull if it moved), then `npm run ready`. A NO-GO is the first item of the session.
1. **Intake.** A line in INBOX.md, a failing test, or a walk warning.
2. **Sort.** Broken → DEFECTS (next free D-id, severity S1–S4). Not broken but should exist or work better → BACKLOG (next B-id, kind). Must be proven → SCENARIOS row. Move the inbox line to **Sorted** with the id.
3. **Decide who acts.** If it needs a business choice (money rules, who may do what, texting customers, data clean-up), mark it `owner decision` / `needs decision` and stop there. Everything else Claude does.
4. **Find, then prove it first.** Find the code with the knowledge graph before reading files: `graphify query "<question>"`, `graphify path "<A>" "<B>"`, `graphify explain "<concept>"` (CLAUDE.md). Then write the test that shows the bug or the missing control, and watch it fail. Unit test for logic and rules, mock journey for a screen flow, page-walk check for something every page must do, a live read-only check when the question is "does the screen match the real data". A test that passes on its first run is broken on purpose once to prove it can fail.
5. **Fix or build.** Smallest change at the shared cause: a token, a shared component, one rule. A redesign starts with a short design note in the BACKLOG row (the screen's job, its main action, what each state shows), using the existing design system.
6. **Verify.** The gates below, on the parts touched, then the full set before reporting "done".
6b. **Push to main and test the main domain.** A push to `main` is a deploy (ENVIRONMENTS.md), so the main domain can only be tested after it. Commit the paths you mean, `git fetch origin`, push `HEAD:main` (no AI co-author lines), then `npm run after-push`: it waits until www.hakumautocare.com and hakumauto.vercel.app both serve that commit (their `/version.json`) and runs `probe:envs` and `ready` against them. Then the live checks for what changed (TESTING.md) and a row in the deploy log. Until the main domain serves the commit, the item stays `fixed …, not yet deployed`.
7. **Document.** Update the row (test name + `fixed` / `done`), SCENARIOS if a scenario is now proven, TESTING.md if a run taught something, and regenerate the generated docs.
8. **Next steps.** `npm run next`, and end the session with that report (below).

## Deciding without you, and never looping

You said: decide without me and keep going. These rules make that safe and stop a session getting stuck.

**Claude decides, without asking:** the order of work (S1 first, then S2, ready backlog, scenarios), how to fix it, what to test, what to delete as dead code, wording, layout inside the design system, which docs to update. A choice with two reasonable answers gets the safer one, written in the row.

**Never touched, even to fix:** the landing page and the other public pages (owner rule, CLAUDE.md). A finding there is logged and parked for you, never edited.

**Only you can do these, so Claude parks them with a recommendation and moves on:** anything needing a key or a sign-in (Vercel, Supabase, BrandTxt), a database migration, a deploy, real money or a real sale, real texts to anyone but your number, deleting real data, and shop rules (who may void, what customers are texted). The row says `owner decision: <recommended answer>`; it shows under *Needs you* with that default, and the work continues on everything else.

**No loops:**
1. A question you passed over is never asked again (the commit question, a decision you ignored). It stays in *Needs you* once.
2. A defect that cannot be reproduced and has nothing to build gets the status `watching: …`: it leaves the do-now list (it never becomes the next prompt) and is not counted as fixed. It is reopened if a walk names it again.
3. Two failed attempts at the same fix: stop, write what was tried into the row's status (`blocked: tried A, B`), take the next item. Do not re-run an unchanged command to see if it passes.
4. After a clean run, do not repeat it. Run again only after a change.
5. One Playwright run at a time.
6. At most one question per reply, at the end, only if your answer changes what happens next.
7. Every reply ends with the *Next prompt* from NEXT.md, so the next session starts from a ready line, not a blank page.

**Bypassing for tests (allowed):** the mocked backend and the host-name trick in `e2e/mock/environments.spec.js`; real accounts through the password-free QA sign-in (localhost needs no key; the Vercel link needs the private key, see ENVIRONMENTS.md); a throwaway key for local live runs; read-only checks against the real database. **Never bypassed:** typing a password or code, a live sale, submitting today's real Daily Sheet, running reminder jobs by hand, SQL deletes, migrations, Auth/security settings, texting anyone but the owner's number.

## Gates

| When | Run | Must be |
|---|---|---|
| Start and end of every session | `npm run ready` (read-only probes of production, 1-2 min); `npm run ready -- --full` before a release | **GO** |
| While working | `npm run verify` (changed files only, cached) | green |
| Before saying "done" | `npm test` · `npx eslint .` · `npm run build` | 0 fail · 0 problems · exit 0 |
| Screens changed | `node e2e/run.mjs mock -- e2e/mock --project=desktop-1440 --project=iphone-390` | all pass |
| Any page changed | page walk, desktop and iPhone WebKit: `node e2e/run.mjs mock -- e2e/matrix/page-walk.spec.js --project=desktop-1440`, then `E2E_WEBKIT=1 … --project=iphone-390` | all pass, 0 axe critical/serious (`node scripts/axe-summary.mjs` groups failures) |
| Colours or themes changed | the walk with `E2E_THEME=dark` and `E2E_THEME=light` | all pass |
| A screen's database read or write changed, or a policy, grant or function changed | `node scripts/qa/frontend-write-policy-audit.mjs` (every table the screens write or read and every function they call, against the live policies and rights) | verdict clean; a new finding is a defect or a written `KNOWN` entry |
| A read policy (RLS) changed | the 3-step proof in TESTING.md: `node --env-file=.env scripts/rls-visibility-snapshot.mjs --compare <before>` · `scripts/db-read-timings.mjs` · live page walk | `identical`, no read over 1 s, 0 `auth-rls` |
| Start of a session and after a deploy or migration | `node scripts/db-rls-error-scan.mjs 24` (real traffic in the production logs) | `verdict: no RLS or permission errors in real traffic` |
| Applying a migration the owner approved in the chat (never `supabase db push`) | 1. it is guarded (refuses on drift: a fingerprint or shape check) and has an undo in `scripts/rollback/` · 2. a before-snapshot (`rls-visibility-snapshot.mjs > before.json`) · 3. a dry-run on production that ends in `rollback`, with a real-data check of what it changes (D-055: refund-day sheets; D-056: each person's rights signed in as them) · 4. apply · 5. compare the snapshot, re-run the audit and the logs scan, prove it live with a reversed change (D-094: `scripts/qa/prove-branch-settings-write.mjs`) · 6. add its version to the D-089 history command | dry-run OK, `identical`, audit clean, live proof passes |
| A route, table, API or flow added or removed | update the diagram in `docs/architecture/` (archify JSON) and run `npm run archify:check` | exit 0 (needs the archify CLI installed, see DEFECTS D-095) |
| Before a release | `npm run e2e:docs` (regenerates COVERAGE, ROUTES, pages) · `E2E_VITALS=1` speed check · live journeys in TESTING.md | as above |
| After a deploy, or any change to sign-in, hosts or headers | `npm run probe:envs` · `node e2e/run.mjs mock -- e2e/mock/environments.spec.js --project=desktop-1440` | main PASS, Vercel PASS (both pass since 25 Dec) · read the script policy: `/operations` has no `unsafe-inline`, public pages keep theirs (`tests/staffCsp.test.js` pins it) |
| After a push to `main` | `npm run after-push` (waits for the deploy, then `probe:envs` and `ready` on the real sites) · the live checks for what changed | both addresses serve HEAD · PASS |
| After any code change | `graphify update .` | graph current |

Run one Playwright command at a time: two runs delete each other's results.

## Frontend RLS traps (check every screen that reads or writes)

Row-level security errors are the most common break when screens talk to Supabase directly. Each trap, and what catches it here:

| Trap | What the user sees | Caught by |
|---|---|---|
| The role has no right (grant) on the table or column | "permission denied for table x" on save | `frontend-write-policy-audit.mjs` (`no-…-grant`), D-094 |
| A write no policy allows | "new row violates row-level security policy" | the audit (`no-insert-policy` …), live journeys |
| `update` / `delete` the policy hides | **nothing**: 0 rows change, the screen says "saved" | wrap the query in `checkedWrite(...)` (`src/lib/checkedWrite.js`); `tests/writeModuleRatchet.test.js` (in `npm test`) fails when a file gains a raw update or delete; the audit's `no-select-policy`; a mock test answering 200 with `[]` (`e2e/mock/write-module-not-saved.spec.js`) |
| `insert(...).select().single()` where the read policy cannot see the new row | the write succeeds but the screen shows an error | the audit (`read-back` with `no-select-policy`) |
| `upsert` needs INSERT **and** UPDATE (and SELECT) | first save works, the second fails | the audit treats upsert as both |
| `.single()` on a row RLS may hide | "JSON object requested, multiple (or no) rows returned" | prefer `.maybeSingle()` for reads that may be empty |
| A view without `security_invoker` | shows rows the user should not see | `tests/*Rls*.test.js`, advisors (DATABASE.md) |
| A policy that calls a function per row | slow page, then a statement timeout | the timings script, D-048 |
| A function (`rpc`) the role may not run, or that does not exist | "permission denied for function" / "function not found" | the audit's function check |

Never fix an RLS error by adding `security definer`; give the exact rights the screen needs (column grants + a policy with the same `USING` and `WITH CHECK`), like `20261227120000_branch_attendance_settings_write.sql`.

## Testing with real data

Real data is allowed for testing, inside the rules in TESTING.md ("Live runs: safety rules"): staff sign in with the password-free QA sign-in; real texts go only to the owner's number; writes are tagged `[E2E] <run id>` and reversed through the app. Live runs use 2 browsers at most (the default since D-093): the production database is the smallest size and more load slows the shop's own screens. Even when testing, these never happen without the owner's yes in the chat: a POS sale, submitting or approving a real Daily Sheet, running the reminder jobs by hand, SQL deletes, migrations, or changing Auth / security settings.

## Redesigns and missing buttons

- **Finding them.** Every walk lists each page's controls in `pages/<page>.md` and takes a screenshot per persona and device. Review those, the journeys, and the inbox for: a task that cannot be finished on screen (missing step), a control that should exist (missing button), a screen that is hard to use (redesign), duplicated screens (simplify).
- **Recording them.** One BACKLOG row each: page, the need in one sentence, the evidence (screenshot, walk, defect), and whether it needs your decision.
- **Building them.** Only from `ready`. Design note first, then a failing mock journey or page check, then the build in the existing components and tokens, then the gates. Keyboard, phone (390 px) and both themes are part of done.

## End of every session

Claude finishes every working session with:

0. **Progress**: the one-line `Progress:` figure at the top of NEXT.md (scenarios proven, defects fixed, backlog done), so "how far are we" is never a guess.
1. **Done**: what changed and the proof (tests, gate results), in plain words.
2. **Not done or not proven**: anything skipped, flaky or unverified, said plainly.
3. **Next steps** from `npm run next`, in its three groups: *I can do now*, *Needs you*, *Waiting for a deploy*, with the one or two Claude recommends doing next.
4. **The next prompt**, copied from NEXT.md section 4, so you can paste it as is.
5. **One question**, only if your answer decides what happens next (a decision, an approval). Never one you already passed over.

## Ids and numbering

D-ids and B-ids are never reused; take the next free number written at the top of each file. Scenario ids follow the area letter (A sign-in … K quality); check the table for the last one before adding.
