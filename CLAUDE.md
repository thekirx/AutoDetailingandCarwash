## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).

## Owner rule: do not touch the landing page

Only the system (staff screens, POS, queue, finance, the signed-in customer app) is changed. Never edit the landing page or the public marketing pages (`src/pages/PublicLandingPage.jsx`, `src/components/public/**`, `src/styles/bredesign.css`, public header/footer, public queue, contact, legal). A finding there goes in DEFECTS.md as parked. Global replaces across `src/` must skip them.

## Working loop (test, fix, build, document, decide)

Every session follows `docs/system/WORKFLOW.md`:
- Start: sort any new lines in `docs/system/INBOX.md` into `DEFECTS.md` (broken) or `BACKLOG.md` (build / redesign).
- Work: prove first (a failing test), fix at the shared cause, run the gates in WORKFLOW.md, update the row and docs.
- End: run `npm run next` and finish the reply with Done · Not done or not proven · Next steps (I can do now / Needs you / Waiting for a deploy) · at most one question.

## Archify (principal diagrams)

Validated architecture / workflow / sequence / dataflow / lifecycle diagrams use the global **archify** skill (`~/.claude/skills/archify` since the skills move; `scripts/archifyBin.mjs` also finds `~/.agents` / `~/.cursor` installs or `ARCHIFY_BIN`).

Rules:
- Pair with graphify: evidence first, then Archify JSON → `validate` → `deliver` → `visual-check`.
- Put specs + HTML under `docs/architecture/`.
- Default showcase quality; do not claim deliver success on non-zero exit.
- Principal full-stack sessions also follow `principal-fullstack-workflow` + finish-goal (no fake-ready).
- **SMS policy:** BusyBee outbound **customer reminders/status only** — no inbound replies, **no owner daily SMS** (Finance accept → web push). Do not treat `OWNER_SMS_PHONE` as a readiness gate.
- Optional exploratory browser agent: `docs/qa/JEV-BROWSER-AGENT.md` (`~/tools/jev-ultrafast`) — not a substitute for Puppeteer FLOPS/money e2e.
- Setup & verification: `archify.config.json`, `docs/architecture/hakum-platform.architecture.{json,html}`, `docs/architecture/archify-map.json`, `docs/architecture/archify-baseline.json`.
- Commands: `npm run archify:check`, `npm run archify:analyze`, `npm run archify:audit`, `npm run archify:doctor`.
