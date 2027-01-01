# Whole-system UX scan: shared brief (read this first)

Project: `<project folder>` (Hakum Auto Care: React 19 + Vite + Supabase, Tailwind, "Daylight" staff design).
Read `PRODUCT.md` (users, purpose, principles) before judging anything.

## Your job
Look at EVERY route, tab, role and device in your area and find what stops the system being complete and easy to use:
- **missing button**: an action the user obviously needs on that screen but cannot do there (or must go elsewhere for).
- **missing step**: a flow that dead-ends, skips a confirmation, a next step, a success/undo, or leaves the user not knowing what happens next.
- **state**: missing or confusing empty, loading, error, offline, permission-denied, or "nothing to do" states.
- **redesign**: a screen whose layout/hierarchy makes its main job hard (too many equal options, buried primary action, cramped phone layout, wrong density).
- **simplify**: duplicated screens/tabs, the same thing reachable three ways, jargon, steps that can be removed.
- **copy**: labels that are internal words, unclear, inconsistent, or not what a Manila car-wash worker would say.
- **defect**: something visibly broken (overlap, cut-off text, wrong data shown, control that does nothing).
- **feature**: a genuinely missing capability the business needs for this area (only when the evidence is strong).

"Straightforward" matters more than adding things: prefer removing, merging and clarifying over new features.

## Rules (the owner's, non-negotiable)
- **Read only.** Do not edit, create or delete any file in the project. Do not start dev servers or browsers. Do not run e2e tests. Write only your own report file (path given in your prompt).
- **Never in scope:** the landing page and public marketing pages (`src/pages/PublicLandingPage.jsx`, `src/components/public/**`, `src/styles/bredesign.css`, public header/footer, `/queue` public pages, `/book`, `/complaints`, `/refer`, `/r/:code`, `/f/:slug`, contact, legal, blog/events public pages). If you notice something there, list it once under "Parked (public pages)" and move on.
- SMS is outbound customer reminders/status only: no inbound SMS inbox, no owner daily SMS. Do not propose those.
- Paid POS is the only income truth; one Daily Sheet per branch per Manila day. Do not propose flows that break these.
- Never print secrets or customer phone numbers.

## Evidence you have
- **Screenshots of every route × role × device** (mocked data, 31 Dec 2026): `~\hakum-test-gallery\2026-12-31-mock\<device>\<persona>\<route-slug>[--tab-<Tab>].jpg`.
  Devices: `desktop-1440`, `laptop-1024`, `tablet-768`, `iphone-390`, `android-412`, `tv-1920`. Personas: `boss` (Owner / Super Admin), `asa` (Assistant Super Admin), `admin-bacoor` (Branch Admin), `opslead` (Operations Lead), `tl-bacoor` (Team Lead), `crew-bacoor`, `detailer-bacoor`, `sales` (Customer Rep), `marketing`, `video`, `investor-bacoor`, `customer`, `guest`.
  Today's partial run is in `...\2027-01-01-mock\`. Use the Read tool on a .jpg to see it. Mock data means many lists are empty: judge the empty state, and read the code for the filled state.
  `~\hakum-test-gallery\2026-12-31-mock\records.json` lists each walk record (route, persona, device, screenshot, controls).
- **Per-route docs with every control on the page:** `docs/system/pages/<route-slug>.md`.
- **Who can open what:** `docs/system/ROUTES.md`.
- **Source:** find each screen's component with Grep (component names are in the page docs' first line, routes in `src/App.jsx`).
- **Known items (do not re-report as new):** `docs/system/DEFECTS.md`, `docs/system/BACKLOG.md`, `docs/system/SCENARIOS.md`, `docs/system/INBOX.md`. Grep them for a keyword before reporting. If a finding is already there and still true, put its ID in the Known column; if it says fixed but you still see it, report it as new and say so.
- Nielsen heuristics and cognitive-load checklist: `~\.claude\skills\impeccable\reference\critique-rubric.md` (read the Heuristics Scoring Guide and Cognitive Load sections).

## Coverage is mandatory
Before findings, fill a coverage table with ONE row per route AND per tab in your area: which screenshots you opened (at least desktop-1440 and iphone-390 for the main role; add the other roles that see a different screen), and a verdict (`ok` or finding IDs). A route or tab with no row means the scan is incomplete. Open the screenshots; do not guess from file names.

## Report format (write it to your report file, then return a short summary)

```
# <Area> scan

## Coverage
| Route / tab | Roles checked | Screenshots opened (device/persona) | Source read | Verdict |

## Heuristic scores for this area (0–4 each, with the finding IDs that earn the next point)

## Persona walks
(2–3 walks: the area's main real users doing their main job; name the exact element where each stumbles)

## Findings
| ID | P | Kind | Route / tab | Roles | Device | What is wrong or missing | Fix (concrete, one or two sentences) | Evidence (file:line and/or screenshot path) | Known |
```
IDs: use your prefix (given in your prompt) + number, e.g. `FL-01`. Severity: P0 blocks the task, P1 major difficulty or a support call, P2 annoyance with a workaround, P3 polish.
Be concrete and honest: name the exact element, say who it hurts, give a fix. No "consider exploring". One defect per row, no bundling.

## Also list at the end
- **Parked (public pages)** (if any)
- **Biggest 3 opportunities** in this area to make it complete and straightforward, in one line each.
