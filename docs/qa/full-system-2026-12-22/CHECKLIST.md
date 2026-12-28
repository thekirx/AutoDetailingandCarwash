# 17 — Master checklist (tick as you go)

One page to show that **everything** was run. Copy it into `docs/qa/full-system-2026-12-22/CHECKLIST.md` at P0 and tick there; this file stays blank. Legend: `[ ]` not run · `[x]` pass with evidence · `[F]` failed (defect id) · `[B]` blocked (reason) · `[N]` not applicable (reason). A box is ticked only when the evidence file exists.

## Gate 0 — before anything
- [B] D1 staging vs production decided  · [B] D2 tagging/cleanup accepted  · [B] D3 SMS numbers and kill-switch  · [B] D4 devices named  · [B] D5 run window  (all OPEN, asked in RERUN.md)
- [x] G0 (P0/G0-live-build.md): build under test is live (commit, URL, deploy `READY`)
- [B] Credentials ready via env var names; Supabase token rotated (no staging, no credentials)
- [B] S-0 baseline sweep (file 16): console done on public pages; Vercel logs, DB invariants, advisors need a read-only token
- [x] Evidence folder and `STATE.md` created

## 1. Automated static and unit (P1) — file 16 §16.1–16.2
- [x] `npm run lint` 0 errors  · [x] `npm test` 3,053/3,053 (P1/unit.log; the 44 new tests pass when run on their own)  · [x] `npm run build` ok
- [x] `npm run audit:api-auth` 0 findings  · [x] `npm run check` 5/5  · [F] `npm audit --omit=dev` 1 high (D-001 papaparse)
- [x] Bundle secret scan 0 hits (FE-16)  · [x] design-token test passes (inside npm test)

## 2. Playwright (file 15)
- [x] T1 `npm run test:system` desktop **and** iPhone 13: 68/68 on 2 workers; on 8 workers 67/68, the 1 failure passed alone (D-015 cold dev-server flake) — P1/playwright-system-w8.log
- [ ] T1 additions: `validation-matrix`, `error-states`, `xss-render`, `double-submit`, `responsive-sweep`, `a11y`, `nav-completeness`
- [B] T2 (after D1): account paths A–E · lifecycle · POS · Daily Sheet · notifications · attendance · maintenance
- [ ] Global guards PW-G01…G12 enforced on every spec (0 console errors, 0 failed requests, 0 overflow, 0 serious a11y)
- [ ] Two consecutive full green runs; report archived (1 clean run + 1 run with 1 flake)

## 3. Existing scripts (P1)
- [ ] `e2e:nav-walk` · [ ] `e2e:role-qa` · [ ] `e2e:money-path` · [ ] `e2e:responsive` · [ ] `_tl-responsive-validation` · [ ] `e2e-attendance` (header read first) · [ ] `e2e:db-refusals` (header read first) · [ ] `test:browser`

## 4. Input and error validation (file 14)
- [ ] V-U01…U18 universal edge inputs on every form class
- [ ] A Identity (logic layer ✔ 36 pass + D-004, UI on live: human walk of /signin done, D-013): phone, plate (incl. DB4135 variants), name, birthday + lock, email, password, terms, auth errors, account states
- [ ] B Staff creation: email, name, role, branch, phone, username, duplicates, wrong-branch, deactivate
- [ ] C Ticket: services, cancel reason, crew gate, illegal transitions, admin override, double handoff, raw-error mapping
- [ ] D POS/money: GCash ref, quantity, price ceiling/discount reason, awards, birthday code, voucher states, cash/split, handoff integrity, centavos
- [ ] E Daily Sheet: cash-advance code, expense, submit checks, daily-rate guard, role/branch refusals, approve twice, reopen, retired RPCs, date range
- [ ] F Notes, notification copy lengths, public-form guard, uploads, import bundle, settings forms
- [F] 14.3 server/DB refusal probes: V-S01–S03, S05, S09, S10, S12, S13 run on main domain, 113/119 pass; D-005, D-006, D-007, D-008 (P1/main-domain-probes.md). 0 leaked internals, 22 anon table reads all empty
- [ ] 14.4 presentation: offline, 500/401/403, empty, huge list, error boundary, copy hygiene
- [ ] `validation-results.csv` complete; every NO-RULE / LEAK / PARTIAL has a defect id

## 5. Backend and frontend error sweep (file 16)
- [ ] S-1 after each phase and S-2 after the shop day: console 0 · Vercel runtime 0 new · Supabase logs 0 new · invariants INV-01…10 no new rows · advisors no new ERROR
- [ ] Long-session memory/realtime check FE-10 · [ ] service-worker update FE-11 · [ ] PWA install FE-12

## 6. Roles (P2) — each: README read, USER-FLOW walked, every TEST-PLAN row run, desktop **and** phone
- [B] Team Lead · [B] Branch Admin · [B] Crew · [B] Customer · [B] Owner/Super Admin · [B] General Admin · [B] Operations Lead · [B] Customer Rep · [B] Detailer · [B] Marketing · [B] Video Editor · [B] Investor (all need logins; T1 mocked route matrix per role passes) · [x] Guest (system-side only): 19 persona runs + human-eye pass of /signin, /queue/bacoor, /queue/bacoor/tv, /operations/login (D-011..D-014)
- [ ] Route allow/deny matrix (file 02) matches for every role · [ ] permission grants for General Admin tested on/off

## 6A. Per-role UI walk, local harness (added 23 Dec) — evidence in roles/SUMMARY.md and roles/<id>/
Each: phone + desktop, every page opened, every visible button clicked, screenshots saved, judged by eye (FINDINGS.md). This is the UI layer only; the live items in §6 stay blocked.
- [x] Owner / Super Admin · [x] Assistant Super Admin · [x] Branch Admin · [x] Operations Lead (D-024 note) · [x] Team Lead · [x] Sales · [x] Crew · [x] Detailer · [x] Marketing · [x] Video Editor · [x] Investor · [x] Customer (12 account pages)
- [x] Guest / public pages: persona sweep + built-in browser pass (P1/persona-sweep.md)
- [x] Account menu (Settings / Sign out) opens for Owner, Admin, Ops Lead on phone and desktop — regression `account-menu.spec.js` (red-first; D-021 fixed locally, needs deploy)
- [x] Shop TV board is TV-only: phone/portrait → customer queue, 1920×1080 stays on the board (tests/shopTvScreenGate.test.js + browser check; local, needs deploy)
- [x] Real-time polling on live: public queue refreshes every 8–9 s (measured in the browser)
- [x] **Owner, Assistant Super Admin and Branch Admin are phone- and desktop-responsive** — `admin-responsive.spec.js`: 3 roles × widths 320/360/390/430/768/1024/1280/1536 × 8 pages = 24 green (was 22 red); screenshots judged in `responsive/` (D-019, local fix)
- [x] Friendly date range on Detailing Board (D-017), labelled filters on Audit log (D-020), named rail buttons (D-022) — local fixes with unit test `dateRangeLabel.test.js`
- [B] Live per-role data checks (clock-in, POS sale, Daily Sheet, payroll, notifications, account creation) — no staging, no credentials

## 7. Cross-role journeys (P3)
- [ ] Path A TL walk-in → customer claim (no duplicate) · [ ] Path B claim states · [ ] Path C self sign-up · [ ] Path D guest booking · [ ] Path E staff creation (owner, BA, TL)
- [ ] **Joax Cuady / DB4135 Toyota Veloz** through all five paths on one number (⚠ CONFIRM before any SMS/push)
- [ ] Every ticket status LC-01…24 incl. redo, cancel, no-show, detailing multi-day
- [ ] Maintenance MT-01…12 · [ ] Loyalty LY-01…10

## 8. Notifications on all devices (file 05)
- [ ] In-app realtime: each event → right roles only, badge, read, deep link
- [ ] Web Push: iPhone installed PWA · iPhone Safari tab (explains install) · Android Chrome · desktop Chrome · desktop Edge/Firefox · permission denied path · re-subscribe
- [ ] SMS (customers only): kill-switch on = rows queued, nothing sent; ⚠ one confirmed real send to the nominated number; no inbound handling; **no owner daily SMS**
- [ ] NT-01…20 each with device evidence

## 9. Daily operations, attendance, POS, payroll (P4–P5)
- [~] Shop-day script steps 1–45 · attendance: **logic done locally** (present/late/absent/not-clocked-in gating, 5-min grace in Manila time; `tests/fullDaySimulation.test.js` Day sim 1) · [ ] BLOCKED live: real clock-in, geofence on a phone, TL override audit, TL own attendance (need staging D1/D4)
- [~] Walk-in, booking, redo, cancel, add-ons, vouchers, loyalty, birthday, cash/GCash/split — **logic done locally**: ticket steps, customer stepper, public queue + TV lanes (no names/phones), SMS wording, TL→POS line, cash/GCash/split/discount/refund (Day sim 2–3) · [ ] BLOCKED live: the real ticket→POS→paid journey (Joax Cuady / DB4135)
- [~] End-of-day: **money parity ₱0 proven in code** (sheet = sales summary = floor money panel; cash/GCash left, salaries, cash advances, over/short, refund, split; Day sim 4, 25/25) · [ ] BLOCKED live: submit → return → approve → reopen and the Finance page reading the same day from the real database (D1)
- [ ] Payroll PY-01…20 hand-calc Δ ₱0.00 · cash advances with approval code · crew paid only after approval
- [ ] Failure injection list from file 06 (offline, double tap, session expiry, wrong branch)

## 10. Usability (P6)
- [ ] 11-task script with real staff, unaided success ≥ 90 %, no task > 2× target
- [ ] Plain-language audit: no jargon/enum/ISO on any role's screen
- [ ] Simplification candidates S1–S14 each marked keep / change / drop with evidence

## 11. Close-out
- [ ] Cleanup list done (cancel with reason / archive / deactivate / void; **no deletes**) · [ ] SMS kill-switch restored to its original state
- [ ] `git status` shows no repo changes beyond the evidence folder (CI, tests, scripts, fixture fix are uncommitted) · [x] servers I started are stopped (4173/4174 free)
- [ ] S-2 sweep clean or every new item in `defects.md`
- [ ] Final report produced (format in `RUN-ALL-TESTS.md` §13) · [ ] defects triaged S1→S4 with fix order
- [ ] **Release rule:** zero open S1, zero open S2 without workaround, all gates G0–G7 passed

## 12. Test kinds complete (file 18) — each: done with evidence · deferred by owner decision (record it) · N/A (reason)
- [x] 1 Static (ESLint ✔; `checkJs` not adopted) · [F] 2 Secret + dependency scan (secrets ✔, deps D-001) · [ ] 3 SAST · [ ] 4 Unit + coverage · [ ] 5 Property-based · [x] 6 Model-based transitions (121 pairs, revert-proved) · [ ] 7 Mutation (critical modules ≥ 80 %)
- [ ] 8 Component · [ ] 9 API contract + authz · [ ] 10 Database/RLS (repeatable) · [ ] 11 Integration on real backend · [ ] 12 E2E Playwright · [ ] 13 Cross-engine (WebKit, Firefox, Chromium)
- [ ] 14 Visual regression · [ ] 15 Accessibility (axe + keyboard + screen reader) · [ ] 16 Responsive/device · [ ] 17 Front-end performance · [ ] 18 DB/API performance · [ ] 19 Load/soak (staging only)
- [ ] 20 Security/abuse (ASVS list §18.6) · [ ] 21 Concurrency/race · [ ] 22 Resilience/chaos · [ ] 23 Time and timezone · [ ] 24 PWA/service worker · [ ] 25 Notification delivery
- [ ] 26 Data integrity/reconciliation · [ ] 27 Import/export (CSV injection) · [ ] 28 Compatibility matrix · [ ] 29 Localisation/content · [ ] 30 Usability/UAT · [ ] 31 Exploratory charters (8) · [ ] 32 Synthetic monitoring · [ ] 33 Backup/rollback drill · [ ] 34 Regression pack grows with every defect
- [ ] CI first green run on GitHub (`.github/workflows/ci.yml`): `verify` job green · `playwright-system` and `browser-suite` green twice, then made blocking
- [ ] Tooling gaps decided (§18.5): CI (started) · staging DB · axe · WebKit/Firefox projects · coverage/mutation · k6 · type-check · error tracking — each marked *adopt now / later / no* by the owner
- [ ] Best-practice rules §18.4 reviewed on every new test (red-first, deterministic, isolated, independent expected values, DB-level assertion for money/identity, no secrets, tagged)

## Counters (fill at the end)
Cases total ____ · run ____ · pass ____ · fail ____ · blocked ____ · N/A ____ · not run ____
Test kinds closed ____ / 34 · Validation rows ____ / ____ OK · Playwright specs ____ / ____ green · invariants new breaks ____
