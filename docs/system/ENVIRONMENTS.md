# Environments: the main domain and the Vercel test link

One page. Both addresses below serve **the same build** and talk to **the same database** (Supabase `lybxhpzzqqyqswvuwpxv`, the only one, with real shop data). What differs is what the app *shows and allows by host name*. Check them any time with `npm run probe:envs` (read-only, never signs anyone in, never prints the key).

| Address | For | Easy login (one-click demo accounts, QA Switch) | Checked by |
|---|---|---|---|
| `https://www.hakumautocare.com` (and `hakumautocare.com`, which redirects) | customers and the real team | **Hidden.** No cards, no QA Switch, `/api/demo-login` answers 404 even with a key, a `?qa=` in the address is ignored and an old stored key is deleted | `e2e/mock/environments.spec.js` (main-domain tests) · `tests/demoLoginQaKey.test.js` · `npm run probe:envs` |
| `https://hakumauto.vercel.app` (any `*.vercel.app`) | testing with real accounts | **Visible** (a click needs the private key). Demo team accounts on `/operations/login`, the demo customer on `/signin`, the QA Switch on every page. Clicking a card asks `/api/demo-login`, which needs the QA key | `e2e/mock/environments.spec.js` (Vercel tests) · `npm run probe:envs` · by hand: the Team Lead card signs in and opens `/operations/queue` (25 Dec) |
| `http://127.0.0.1:5173` / `:4174` | development and the mocked tests | Visible, no key needed (this computer only) | every mock run |

**Script policy (D-008, 26 Dec).** `vercel.json` sends two Content-Security-Policy blocks: `/operations/*` (the staff system) has `script-src 'self' 'wasm-unsafe-eval'`, so an injected script or inline handler is refused; every other path keeps the policy it had. Both addresses behave the same. Check: `curl -sI <address>/operations/login`, read the `script-src` part.

## How the hide/show rule works (three layers, all must hold)

1. **Browser**: `isDemoSite()` in `src/lib/demoLogin.js` is an allow-list: `localhost` and `*.vercel.app`. Any other host, including a domain added later, is hidden by default. On a hidden host a stored key is deleted and `?qa=` is not read (`src/lib/demoSignIn.js`).
2. **Server**: `server/demoLoginApi.mjs` answers 404 unless the request host is on that allow-list *and* the key's SHA-256 matches. It never returns a password, only a session.
3. **No password in the bundle**: `tests/demoSignInNoBundleLeak.test.js`.

## Facts verified on 25 Dec (live, read-only)

- Before the deploy: same build on both addresses (entry file `index-BirL2qx0.js`, ~3 days old). **After the 25 Dec deploy**: both serve entry `index-W6Ta1mF9.js` (still one build for both).
- Main: `/api/demo-login` is 404 with no key and 404 with the key. Vercel: 404 with no key, **200 (check-only) with the key that was written in the site's public JavaScript.**
- **D-081 (S1)**: that key was not a secret, so the Vercel link's easy login was open to anyone who read the page source, on the production database. The main domain was never affected.
  - **Fixed in code and live since the 25 Dec deploy** (probe: main PASS, Vercel PASS, the retired key is refused with 404): the key is out of the code (`tests/demoKeyPrivate.test.js`), the server has no built-in key and is shut without `DEMO_LOGIN_KEY_SHA256`, the cards and QA Switch still show on `*.vercel.app`, and a click without the key says to open the page with `?qa=<key>`.
  - **Done 25 Dec from this computer**: a new key was made (kept in `~/.hakum-qa/qa-key.txt`, in your home folder, outside the repo and outside OneDrive; it was never printed or committed), `DEMO_LOGIN_KEY_SHA256` was set on Vercel for Production and Preview, and the site was deployed. To use easy login by hand, read the key from that file and open `https://hakumauto.vercel.app/operations/login?qa=<key>` once per device. To rotate it later: `npm run qa:newkey`, set the new hash on Vercel, deploy.
- **D-082 (S3)**: both addresses publish the 19-20 demo staff email addresses (Super Admin, Assistants, Admins, …) in a public script file, and the main domain downloads it on the sign-in pages though it never draws it. Next, after D-081 is live.

## How each address is tested

| What | Command | Needs |
|---|---|---|
| Both addresses, now, read-only | `npm run probe:envs` | nothing. Exit 1 if the main domain answers demo sign-in, or if a key anyone can read opens the Vercel link |
| The hide/show rule in a real browser, on the real host names | `node e2e/run.mjs mock -- e2e/mock/environments.spec.js --project=desktop-1440` | nothing (Playwright answers for the host names from the local build) |
| A new private QA key | `npm run qa:newkey` | your terminal; prints the key once, nothing is saved |
| A signed-in sweep of the Vercel link | `E2E_BASE_URL=https://hakumauto.vercel.app HAKUM_QA_KEY="$(cat ~/.hakum-qa/qa-key.txt)" npm run e2e:vercel -- e2e/live/accounts` | the key file in your home folder (never inside the repo). 25 Dec: 27/27 accounts signed in (K09) |
| The main domain with real sessions | `npm run e2e:signin` once, then `npm run e2e:prod` | you sign in yourself (K10) |
| Staff screens as a real person on a phone | [DEVICE-CHECK.md](DEVICE-CHECK.md) | the device |

Real data is used on purpose (see "Testing with real data" in [WORKFLOW.md](WORKFLOW.md)): writes are tagged `[E2E] <run id>` and reversed through the app; no SQL deletes, no migrations, no sale, no real Daily Sheet, no reminder jobs without your yes in chat.

## Access to Vercel itself (D-083, fixed 25 Dec)

The Vercel command line on this computer is signed in (team "Hakum Auto Care's projects", projects `hakumauto`, `hkm-bacoor`, `hkm-batangas`) and the folder is linked to `hakumauto` (`.vercel/project.json`). The Vercel connector in the registry (`mcp.vercel.com`) is read-only (projects, deployments, events); it was offered for connecting but is not needed, because the CLI can also set variables and deploy. If the CLI says "Not authorized" again, the saved login went stale: `vercel logout`, then `vercel login` and approve the code in a browser.

### How a deploy is done

**Since 29-30 Dec a push to `main` deploys by itself.** After the push of `2ca648e9` a Production and a Preview deployment appeared within a minute (`vercel ls hakumauto`), and GitHub's check list for a push now shows "Vercel – hakumauto: Deployment has completed". The GitHub CI workflow was removed on 29 Dec at the owner's request, so nothing blocks a push: the checks (`npm test`, `npx eslint .`, `npm run build`, the bundle secret scan, the mocked browser suite) run on this PC before pushing, and the deployed result is checked with `npm run probe:envs` and the live specs. A second Vercel project, `auto-detailingand-carwash` (another team), also builds on push; it is not ours and not used. **After every push: `npm run after-push`.** Both addresses serve `/version.json` with the commit they were built from (`scripts/buildStamp.mjs`, from Vercel's `VERCEL_GIT_COMMIT_SHA`). The script waits up to 10 minutes until both serve your `HEAD`, then runs `probe:envs` and `ready` against the real sites, and exits 1 if the deploy never appears. Only then are tests on the main domain proof of the new code; before that they test the old build. Write the commit in the deploy log.

The command below still works for a deploy that is not a push:

```
npx vercel deploy --prod --yes --archive=tgz
```

- `--archive=tgz` is required: the free plan allows 5,000 uploaded files a day and the working folder is thousands of files (`api-upload-free`). `.vercelignore` keeps the upload to what the build needs (no `e2e`, `docs`, `tests`, `graphify-out`, screenshots, notes).
- The same deployment serves `www.hakumautocare.com` and `hakumauto.vercel.app`; check both afterwards with `npm run probe:envs`.
- Environment variables: `npx vercel env ls` (names only; values are never printed into files or chat).
- The first deploy attempt of a session often answers `Not authorized`; running the same command again works.

### Deploy log

| Date | Deployment | Entry file | What went live | After-deploy checks |
|---|---|---|---|---|
| 26 Dec | `hakumauto-c06jk2ypg` | | D-008 staff script policy | probe PASS |
| 26 Dec | `hakumauto-o0yvncezv` | | D-090, D-091 | probe PASS |
| 26 Dec | `hakumauto-2guvho2pl` | `index-CR0Vwk9b.js` | D-092 CRM 50 at a time | probe PASS, live walk 616 passed |
| 27 Dec | `hakumauto-hyqnj0mhs` | `index-DqAZpoOl.js` | D-096 Inquiries "Nothing was saved"; geofence save message (D-094 still needs the migration) | probe PASS both, same build; who-sees-what `identical: 18 accounts x 5 tables`; live walk of the changed screens, every role: 103 passed, 0 failed |
| 27 Dec | `hakumauto-1h8qyqhrr` | `index-DSTCkLa5.js` | D-056 screen part (finance, sheet and content rights by role and grant only); D-094 migration applied the same day | probe PASS both, same build; who-sees-what `identical: 18 accounts x 5 tables`; logs scan 2 h clean; live walk of finance, payroll, Daily Sheet, settings, content, attendance and employees, every role: 121 passed, 0 failed |
| 27 Dec | `hakumauto-ah9lmggcd` | `index-BTqV-_nY.js` | write module (D-097: 64 saves say "Nothing was saved" when row-level security changes nothing), tab-bar edge fade (D-018) | probe PASS both, same build; who-sees-what `identical: 18 accounts x 5 tables`; logs scan clean; full mock suite desktop + iPhone all pass; live walk of the changed screens: see the D-097 row; **28 Dec live read-only walk** (page + tab walk, desktop-1440 + iphone-390, every ops route, no clicks): 564 passed, 0 failed, 84 skipped |
| 29 Dec | `hakumauto-gjpfjzc4x` | `index-Bk3JYITj.js` | B-003 quiet owner bell, B-004 booking reminder texts, B-002 team login message (pushed to `main` first: `461521a6`) | probe PASS both, same build; logs scan 2 h: 0 permission errors; live journey `e2e/live/status-notices.spec.js` on the Vercel link: 5 of 5 (owners not rung for waiting, in progress or final check, rung for ready for payment; counter voice played; 5 car-wash texts accepted by BusyBee to the owner's number) |
| 29 Dec (later) | `hakumauto-elbsnf0it` | `index-0NZHuGKF.js` | Owner's BusyBee card shows the delivery count next to the balance (D-070); GitHub CI workflow removed (pushes go straight through; checks run locally) | probe PASS both, same build; live read-only `e2e/live/busybee-balance.spec.js` on the Vercel link: 1 of 1 (balance in pesos and the delivery note on the Owner screen) |
| 31 Dec (night) | push of `3aeee08` (commit from `/version.json`) | | D-127 Data Center labels, D-128 notification inbox, D-129 Reviews page, D-131 build stamp + after-push check | `npm run after-push`: both addresses served `3aeee08` about a minute after the push; probe:envs PASS both; ready GO 6 of 6 |
| 1 Jan (00:16) | push of `6eda2de` (commit from `/version.json`) | | B-008 first part (five POS parts split out, no behaviour change), B-010 scripts index, D-132 runner refuses a stale server | `npm run after-push`: both addresses served `6eda2de` about a minute after the push; probe:envs PASS both; ready GO 6 of 6. Before the push: mocked POS journeys and page walks on a fresh build 107 of 107; the live money journey was refused by auto mode, not run |
| 1 Jan (18:31) | push of `dd0e5c7` (commit from `/version.json`) | | Docs only: whole-system UX scan and completion plan (`UX-SCAN-2027-01-01.md`), defects D-133 to D-155, backlog B-011 to B-030 | `npm run after-push`: main served `dd0e5c7` at 18:31:08, the Vercel link at 18:31:29; probe:envs PASS; ready GO 6 of 6. Before the push: unit 3,819 of 3,819, eslint clean, build OK on a clean `npm ci` (files had gone missing from the working copy between 15:56 and 16:12 and were restored from git and the lockfile) |
| 1 Jan (19:10) | push of `93f51f5` (commit from `/version.json`) | | Phase 1 of the UX plan: D-135 sign-up needs the plate on the record, D-133 broadcast fills names and refuses tokens it cannot fill, D-134 crew who tapped Mark done still count as the ticket's crew; D-154 not a defect | `npm run after-push`: main and the Vercel link both served `93f51f5` at the first check (19:10:31); probe:envs PASS; ready GO 6 of 6. Before the push: unit 3,837 of 3,837, eslint clean, mocked browser tests on desktop and phone (broadcast one broken on purpose once: red). **Not yet seen live:** a real crew Mark done then Team Lead send to payment, and a real counter customer signing up with the right and a wrong plate |
| 2 Jan (01:2x) | push of `1779956e` (commit from `/version.json`) | | Phase 1, second batch: D-140 cash and GCash locked in POS settings, D-141 advances branch filter lists real branches, D-142 Detailer and Video editor on Attendance roles, D-136 selected CRM pill visible, D-143 weak-GPS message (rule unchanged, B-033) | `npm run after-push`: both addresses served the same build; probe:envs PASS; ready GO 6 of 6. Before the push: unit 3,849 of 3,849, eslint clean, build passed, mocked browser test for the CRM pill on desktop and phone (broken on purpose once: red). **Not yet seen live:** the POS settings lock with a real owner session, and a real weak-GPS refusal at a branch |
| 2 Jan (after 01:30) | push of `c0d976c6` (commit from `/version.json`) | | D-137 blog and content Edit button pinned in view; plus the deploy row for `1779956e` | `npm run after-push`: main and the Vercel link serve the same build; probe:envs PASS; ready GO 6 of 6. Before the push: unit 3,849 of 3,849, eslint clean, mocked browser test at 1440, 1024 and 390 px (red before the fix). **Not yet seen live:** the pinned column on the real Content page |
| 2 Jan (after 03:00) | push of `dbc58fb9` (commit from `/version.json`) | | UX scan phase 1 remainder: D-138, D-139, D-144 to D-152, D-155 fixed; D-153 on watch | `npm run after-push`: main and the Vercel link serve the same build; probe:envs PASS. **`ready` was NO-GO 2 of 6 at first, and that was not a verdict on the app:** the Supabase access token is rejected ("Invalid access token"; the token file is dated 26 Dec and was due to run out on 2 Jan), so open sign-up (D-007), QA accounts out of money lines (F06), the 24 h RLS error scan and the screen write policy audit could not run. The sign-up line reads "OPEN" only because the config could not be read; it is unproven, not seen open. Before the push: unit 3,894 of 3,894, eslint clean, 143 of 146 mocked browser tests passed at 1440 (3 route-matrix timeouts under load all passed alone; one clock-in wording regression from D-143 found and fixed). **Not yet seen live:** every fix in this row; the Select words on real filters; the laptop sidebar; the new-hire sign-in box; axe results for all tab walks. **Then:** a new Supabase token arrived the same day and `npm run ready` re-ran: **GO 6 of 6** (sign-up closed, QA accounts out of money lines, no RLS errors in 24 h, every screen write has a grant and a policy). |
| 2 Jan (afternoon) | push of `ebee2edf` (commit from `/version.json`) | | B-014 part 1 (broadcast Send asks who it reaches first) and B-026 ("Who used it" list on every voucher); B-034 filed (read-only) | `npm run after-push`: main and the Vercel link serve the same build; probe:envs PASS; `ready` **GO 6 of 6**. Not seen on the live site yet: the broadcast confirm and the voucher list were proven in the mocked browser only |
| 2 Jan (evening) | push of `2f011390` (commit from `/version.json`) | | B-017: Reset sign-in on an employee (new `reset_link` option on `/api/update-staff`, same caller and branch checks, nothing sent), branch status changes ask first, launch checklist reads the map pin and crew count | `npm run after-push`: main and the Vercel link serve the same build; probe:envs PASS; `ready` **GO 6 of 6**. Not seen on the live site yet: all three parts were proven in the mocked browser only, and no real reset link was made |
| 2 Jan (night) | push of `085094f4` (commit from `/version.json`) | | B-014 finished: broadcast reach count (new `dry_run` option), Send me a test (new `test_send` option), Send a broadcast from a CRM smart group (new `customer_ids` list; a given but empty list now means nobody), honest "Reached N people" summary, profile badge reworded; B-035 filed | `npm run after-push`: main and the Vercel link serve the same build; probe:envs PASS; `ready` **GO 6 of 6**. Not seen on the live site yet: no real broadcast, test send or group send was made; all proven in the mocked browser with the server stubbed |
| 2 Jan (night) | push of `153e6be8` (commit from `/version.json`) | | B-035: new read-only staff call `/api/push-devices` (counts only) and the customer profile line "N phones signed up" | `npm run after-push`: same build on both addresses; probe:envs PASS; `ready` **GO 6 of 6**. The new call answers **401 without sign-in** on the live domain. Not seen as a signed-in staff member on the live site: the count itself was proven only in the mocked browser |
| 2 Jan (night) | push of `5b43bbe2` (commit from `/version.json`) | | B-016: audit log filters run on the server with Load more, "What changed" old → new list, "See changes" on service, employee and branch edit dialogs. No database change | `npm run after-push`: same build on both addresses; probe:envs PASS; `ready` **GO 6 of 6**. Not seen as a signed-in Owner on the live site: proven only in the mocked browser with the audit reads stubbed |

## When you add a domain or a Vercel preview

- A new custom domain needs nothing: it is hidden by default. If you want easy login on it, that is a code change plus a decision, not a setting.
- Every `*.vercel.app` preview shows easy login (the rule is by name). Every preview needs the private key to sign anyone in; without `DEMO_LOGIN_KEY_SHA256` set, none does.

## Where the code runs (30 Dec)
The database is Supabase `ap-northeast-2` (Seoul). The API functions run in `icn1` (Seoul), pinned in `vercel.json` (`regions`), so each database call is a few milliseconds instead of two Pacific crossings (D-119). Check any time: `curl -s -D - -o /dev/null -X POST https://www.hakumautocare.com/api/demo-login | grep -i x-vercel-id` must end in `::icn1::`. The edge (`sin1`) only forwards.
