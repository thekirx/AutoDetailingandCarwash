# Re-run guide and stuck protocol (updated 22 Dec 2026, evening)

Say **"run the full test again"** and follow this. One role at a time, every step short or backgrounded.

## A. One-off setup (once per session)
1. Start ONE dev server and warm it: `npm run dev -- --host 127.0.0.1 --port 4174 --strictPort` (background). Note its PID so you can stop it at the end.
2. Do not run anything else heavy against it while a role walk runs (it makes pages crash or go blank; results from such minutes are invalid and must be rerun).

## B. Per-role walk (local harness, scripted backend, every write refused)
```
ROLE_WALK=tl npx playwright test -c playwright.rolewalk.config.js          # one role, phone + desktop
ROLE_WALK=all ...                                                          # all roles, in sequence (use a loop, see roles/ALL-run.log)
ONLY_PATHS=/operations/planning,/operations/crm ...                        # re-walk chosen pages (give 2+ paths, or set MSYS_NO_PATHCONV=1 in Git Bash)
BUTTONS=0 / MAX_BUTTONS=14 / SKIP_SELECTS=1 / IDLE_MS=9000 ...             # tuning
```
Roles: `boss asa admin opslead tl sales crew1 detailer marketing video investor customer`. Output per role in `roles/<id>/`: `REPORT-phone.md`, `REPORT-desktop.md`, screenshots, `progress-*.log`, `FINDINGS.md` (judged by looking). Make contact sheets with the scratch script `contact-sheet.mjs <id> <phone|desktop> <perSheet>` and view them.
Account menu regression: `npx playwright test -c playwright.rolewalk.config.js account-menu`.

## C. Rest of the order
unit/lint/build gates · main-domain probes (read-only) · persona sweep on the live site · human-eye pass in the built-in browser · `npx playwright test -c playwright.system.config.js --workers=4 --reporter=line` in the background · logged-in LIVE role walks: BLOCKED until D1 staging + credentials exist.

## D. How I know it is stuck, and what I do
| Signal | Meaning | Action |
|---|---|---|
| `progress-*.log` has no new line for 40 s | stuck step | the spec's watchdog writes `HUNG >40s after: <step>` and stops the role; read that line |
| Playwright call with no timeout waits forever | harness bug (this happened: `nth(i)` after a re-render) | `actionTimeout 4s` is set in `playwright.rolewalk.config.js`; keep it |
| `Page crashed` / `nothing rendered` on several pages in a row | machine or dev server overloaded | stop other work, rerun that role alone |
| `networkidle` never reached | queue/TV keep a socket open | wait for a named element, never `networkidle` |
| Git Bash turns `/operations/x` into `C:/Program Files/Git/operations/x` | MSYS path conversion | `MSYS_NO_PATHCONV=1`, or pass two comma-separated paths |
| Fixture-based test sees the login page | the `backend` fixture was not requested by the test | destructure `{ page, backend }` |
| A foreground call runs > 100 s | too long | background it and `tail` the log |
| MCP browser hangs on "Loading tools" | `npx` waiting for y/n, no browser binary | `npx -y`, `npx playwright install chromium`, absolute path to `npx`, timeout ≥ 30 s |

## E. Not done, needs the owner (next prompt)
- **D1** staging Supabase project (or written OK for tagged writes on production) + persona credentials via env var names. Unblocks every logged-in LIVE test (real clock-in, POS sale, Daily Sheet, payroll, notifications, account creation paths).
- **D3** SMS numbers / kill-switch · **D4** real devices · **D5** run window.
- Decide: D-007 (switch off open Auth sign-up), D-005 (public staff list), papaparse upgrade (D-001), demo tickets on the live TV board (D-014).
