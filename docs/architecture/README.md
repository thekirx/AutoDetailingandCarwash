# Architecture diagrams (Archify)

Showcase HTML + JSON specs for Hakum principal paths live here.

## Tooling

Global skill: `~/.agents/skills/archify` (Cursor/Claude junctions under `~/.cursor/skills/archify`).

```powershell
$archify = "$env:USERPROFILE\.agents\skills\archify\bin\archify.mjs"
node $archify doctor
node $archify validate workflow .\docs\architecture\<name>.workflow.json --quality showcase --json
node $archify deliver workflow .\docs\architecture\<name>.workflow.json .\docs\architecture\<name>.workflow.html --quality showcase --json
node $archify visual-check .\docs\architecture\<name>.workflow.html --json
```

## Conventions

- Ground nodes in `graphify query` / live code — not invented RPCs.
- Prefer one main path, ≤12 primary nodes, `meta.quality_profile: "showcase"`.
- Keep production SMS/SMTP ops blockers out of “closed” diagrams unless host-proven.

## Whole system (31 Dec 2026)

Start here. Four views of the whole system, then the detailed maps below.

| Question | Type | Artifact |
|---------|------|----------|
| **Which pages exist, and who may open each** (all 90 pages in src/App.jsx, by role; generated, so it cannot drift) | `tree` | [`pages-by-role.tree.html`](./pages-by-role.tree.html) · [spec](./pages-by-role.tree.json) · regenerate with `node scripts/archify/pagesByRole.mjs` |
| **A customer's visit, booking to rewards** (customer, Team Lead and crew, POS, texts, database, and where it is refused) | `workflow` | [`customer-journey.workflow.html`](./customer-journey.workflow.html) · [spec](./customer-journey.workflow.json) |
| **How data moves** (screens, Supabase client or /api, row policies and database functions, tables, realtime, texts, push, Finance) | `dataflow` | [`system-data.dataflow.html`](./system-data.dataflow.html) · [spec](./system-data.dataflow.json) |
| **Who may press which save button** (each role's saves, and the database refusals found and fixed on 31 Dec, D-122 to D-126) | `workflow` | [`buttons-and-guards.workflow.html`](./buttons-and-guards.workflow.html) · [spec](./buttons-and-guards.workflow.json) |

The staff side of a whole day is [`shop-day-flops.workflow.html`](./shop-day-flops.workflow.html); statuses of one car are [`car-visit.lifecycle.html`](./car-visit.lifecycle.html). Each new diagram was built with Archify finalize (validate, deliver, check, browser-check all passing) and looked at in a browser.

## Priority maps

| Concern | Type | Artifact |
|---------|------|----------|
| **Full shop-day lifecycle (all roles)** | `workflow` | [`shop-day-flops.workflow.html`](./shop-day-flops.workflow.html) · [spec](./shop-day-flops.workflow.json) |
| **Daily Sheet money path** | `workflow` | [`daily-sheet.workflow.html`](./daily-sheet.workflow.html) · [spec](./daily-sheet.workflow.json) |
| **Customer texts: when one is sent and how we check it arrived** | `workflow` | [`sms-api-use.workflow.html`](./sms-api-use.workflow.html) · [spec](./sms-api-use.workflow.json) |
| **Phone alerts: turn on once, tap to the right page** | `workflow` | [`alerts-and-tap.workflow.html`](./alerts-and-tap.workflow.html) · [spec](./alerts-and-tap.workflow.json) |
| **Daily Sheet statuses** | `lifecycle` | [`daily-sheet.lifecycle.html`](./daily-sheet.lifecycle.html) · [spec](./daily-sheet.lifecycle.json) |
| **Branch inventory** | `dataflow` | [`branch-inventory.dataflow.html`](./branch-inventory.dataflow.html) · [spec](./branch-inventory.dataflow.json) |
| **Thumbs-down complaint** | `workflow` | [`thumb-down-complaint.workflow.html`](./thumb-down-complaint.workflow.html) · [spec](./thumb-down-complaint.workflow.json) |
| **Status notices and counter voice** (texts, staff bells by role and branch, POS voice; D-109 to D-113, live 28 Dec) | `workflow` | [`status-notices.workflow.html`](./status-notices.workflow.html) · [spec](./status-notices.workflow.json) |
| **Car visit (ticket) lifecycle** (every status, who may move it, the money guards, void and Return to Queue; live paid visit 28 Dec) | `lifecycle` | [`car-visit.lifecycle.html`](./car-visit.lifecycle.html) · [spec](./car-visit.lifecycle.json) |
| **Cash advance code** | `workflow` | [`cash-advance-code.workflow.html`](./cash-advance-code.workflow.html) · [spec](./cash-advance-code.workflow.json) |
| **Birthday code** | `workflow` | [`birthday-code.workflow.html`](./birthday-code.workflow.html) · [spec](./birthday-code.workflow.json) |
| **Promo voucher** | `workflow` | [`promo-voucher.workflow.html`](./promo-voucher.workflow.html) · [spec](./promo-voucher.workflow.json) |
| Money triangle detail | `workflow` / `dataflow` | create on demand → `money-path` |
| Queue statuses | `lifecycle` | create on demand → `queue-status` |
| Daily Sheet reopen | `sequence` | create on demand → `daily-sheet-reopen` |

End of shift + Floor payroll were retired on 2026-10-01 (see [`docs/daily-sheet/README.md`](../daily-sheet/README.md)); do not draw them as live paths.

Canonical map: Customer · Sales · Crew · TL · Branch Admin · SA/ASA · Investor from book → bay → POS → Daily Sheet → Finance approve → books/P&L. Showcase validate 9/9 + visual-check required after every re-deliver. Do not edit the HTML by hand.

## Checks (28 Dec 2026)

- `npm run archify:check` and `npm run archify:audit` find the CLI through `scripts/archifyBin.mjs` (`ARCHIFY_BIN`, then
  `~/.claude/skills/archify`, `~/.agents`, `~/.cursor`). They had stopped finding it after the skills move.
- Code analysis skips `e2e/.output`, `test-results` and `.auth` (a live run writing there failed the audit).
- Baseline refreshed 28 Dec: the same findings with moved line numbers (all 118 failing ids were already accepted),
  10 low-level complexity notes added, 7 gone. Audit: none new. 13 diagrams valid, including `status-notices.workflow`; 14 with `car-visit.lifecycle` (added 28 Dec evening). 18 on 31 Dec with the four whole-system views above.
