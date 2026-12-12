# Live re-check of hakumauto.vercel.app — 2026-12-12

Checked against `docs/FULL_E2E_AUDIT_CHECKLIST_2026-12-08.md`. Both domains serve the same bundle (`index-BtFhlW4O.js`), and the latest deployment is `ae4b600` on `main`. The browser checks used Playwright and Chromium from a cloud session. The logged-in walks only navigated pages and wrote no data.

## Findings (most severe first)

| # | Severity | Finding | Evidence |
|---|---|---|---|
| 1 | **CRITICAL** | **Anyone can sign in as Super Admin on the live production database from hakumauto.vercel.app.** `DEFAULT_QA_KEY` sits in plain text in `src/lib/demoLogin.js` and ships in the public chunk `/assets/demoAccounts-*.js`. Its SHA-256 is the server's `QA_KEY_SHA256`, so `/api/demo-login` accepts it. The quick role switcher also stores it for every visitor on `*.vercel.app`. Comments in `server/demoLoginApi.mjs` say only the hash is public. That stopped being true in `007abb1` (2026-11-25). The production domain correctly returns `404`, but the Vercel link talks to the same Supabase project (`lybxhpzzqqyqswvuwpxv`). | `POST hakumauto.vercel.app/api/demo-login {check:true,key:<bundled key>}` → `200 {"ok":true}`. All 18 accounts, including `boss`, signed in with one click and no secret. |
| 2 | HIGH | **Desktop cookie banner: "Accept all" opens the chatbot instead of accepting.** `.hakum-bot-root` (`z-index: 88`, fixed bottom-right) sits over `.cookie-consent` (`z-index: 80`). Clicking the button's center opens the concierge panel, nothing is saved and the banner stays. | 1280px `/book` and 1440px `/`: banner still shown, no `hakum_cookie_consent`, chat panel open. Works on `/services/ceramic` and on 390/320px. At 360px the launcher still covers the button's right edge. |
| 3 | MEDIUM | `/refer` layout shift **CLS 0.31 desktop / 0.26 mobile** ("poor"). The shift comes from `.refer-steps`, `.refer-give` and `.bd-page-hero-copy`. | PerformanceObserver layout-shift sources |
| 4 | LOW | `/services/ppf` has **0 `<h1>`** after hydration. The server-rendered shell has 1. The PPF page has no hero headline (`ServiceDetailPage.jsx` only renders an `h2` for ppf). | DOM check at 1280 and 390 on both domains |
| 5 | LOW | **2 `<h1>`** on `/operations/queue/:id` (ticket detail), `/operations/planning?tab=forms` (crew) and `/account` (customer). The 12-08 checklist claimed 1 per page. | role walk |
| 6 | LOW | CLS slightly over 0.1 on 390px `/book` (0.14), `/queue` (0.16), `/events` (0.10), `/queue/bacoor/tv` (0.11). | public crawl |
| 7 | LOW | `/events` card image link (`a.bd-event-media`, `alt=""`) has no accessible name. | a11y scan |
| 8 | INFO | The mobile install sheet shows desktop steps ("install icon in the address bar", "Desktop Safari…") on a 390px phone viewport. | `role_boss_390` screenshot |
| 9 | TEST | `tests/fullTimelineSeedPlan.test.js` fails without `.env`, because the import chain reaches `scripts/seed/september2026Db.mjs`, which throws at import when Supabase keys are missing. This is test hygiene, not an app bug. | `npm test` 2996/2998 (1 fail, 1 skipped) |

## Checklist re-run

| Checklist item | Result today |
|---|---|
| ESLint | PASS (0 errors) |
| `audit:api-auth` | PASS |
| Unit tests | 2,996 / 2,998 (1 env-only failure, #9) |
| `npm audit --omit=dev` | PASS (0 vulnerabilities) |
| Build + SEO prerender | PASS (60 shells, 533 precache entries) |
| Archify audit | NOT RUN (Archify CLI not installed in the cloud session) |
| `npm run check`, DB integrity, daily-sheet money, DB refusals | NOT RUN (need `.env` service keys) |
| Vercel runtime errors (7d) | PASS (0) |
| Public routes ×2 viewports ×2 domains (30 routes, 120 loads) | PASS on HTTP 200, 0 console errors, 0 4xx/5xx, 0 overflow, 0 broken images. Fails noted in #3–#7 |
| Easy Login locked on www | PASS (`/api/demo-login` 404 even with key, 0 switcher nodes on all prod pages) |
| Easy Login/switcher on Vercel link | Works for all 18 accounts, but see #1: it works for everyone |
| Security headers on www | PASS (HSTS, CSP, XCTO, XFO DENY, Referrer, Permissions); `.js.map` 404 |
| SEO assets on www | PASS (robots, sitemap 56 `<loc>`, llms.txt, og-image, manifest) |
| All-roles walk (18 accounts, 1280 + 390 landing) | PASS: correct landing for every role, 0 page errors, 0 4xx/5xx, 0 access walls, 0 overflow. Exceptions in #5 |

Note: the role walk followed the links visible without expanding collapsed menus (Boss 15, ASA 9 and so on), not the full 35-route list.

## Suggested fixes
1. Remove `DEFAULT_QA_KEY` from the client. Rotate the key by setting `DEMO_LOGIN_KEY_SHA256` on Vercel, and either set `DEMO_LOGIN_ENABLED=false` or point the Vercel link at a separate Supabase project. Then review Supabase auth logs for demo-account sign-ins from unknown IPs since 2026-11-25.
2. While consent is pending, hide the chatbot launcher or lift it above the banner, for example `body.has-cookie-banner .hakum-bot-root { bottom: <banner height>; }`. Alternatively give `.cookie-consent` a higher z-index than 88.
3. Reserve space for the `/refer` hero and steps, and give PPF an `h1`.
