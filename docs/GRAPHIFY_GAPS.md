# Graphify gap audit — principal fullstack view

Updated **2026-12-06** (`321` live migrations through `20261203100000_pos_sale_breakdown_sync`, `4b787e62` + `33/33` Revision & QA Checklist verified live, `100` RLS-enabled public tables, `14` views, `158` RPCs/functions, `52` triggers, `185` FKs, `299` total RLS policies, `34` active services including `Polish`, `44/44` `/api/*` auth handlers, Command Shell `6` primary modules + `Employees` hub in `More` for `operations_lead`, `complete_pos_sale_impl` `subtotal_minor = total_minor + discount_minor` sync, `guard_duplicate_detailing_booking`, Archify v3.3.4, Graphify v0.9.127) (`GRAPHIFY_MEMORY`, `GRAPHIFY_WORKFLOWS`, `GRAPHIFY_SEAMS`, `GRAPHIFY_FRONTEND`).

## Verdict

**Graphify knowledge dump for DB + workflows + frontend seams = complete** for principal navigation.
Remaining items are **ops/dashboard** (SMTP, Vercel secret parity, observability) or **AST limitations** (static image maps) — not missing product memory.

## Completeness checklist

| Seam | Status | Doc |
|------|--------|-----|
| Domain narrative (queue/bookings/money/roles) | Done | MEMORY, WORKFLOWS, user stories |
| Table / view inventory | Done | MEMORY |
| Hub columns + policy names | Done | DB_DETAIL |
| All 158 RPC signatures + security | Done | DB_FULL |
| All 52 user triggers | Done | DB_FULL |
| Full FK map (185) | Done | DB_FULL |
| Enums + critical CHECKs | Done | DB_FULL + WORKFLOWS |
| Hub RLS USING/WITH CHECK | Done | RLS |
| Storage object policies | Done | RLS |
| FE ↔ DB authz bridge | Done | RLS + FRONTEND |
| Money JSON payloads | Done | MONEY_PAYLOADS |
| Routes + allowRoute matrix | Done | FRONTEND |
| `/api/*` gateway map | Done | FRONTEND + WORKFLOWS |
| Env **names** (no secrets) | Done | SEAMS |
| Graph freshness vs HEAD | Discipline | `graphify update .` after pulls |
| Auth SMTP / Vercel parity / Sentry | Ops outside repo | SYSTEM_GAPS |
| jsonb field-level JSON Schema files | Optional polish | MONEY_PAYLOADS sufficient |
| `bredesign/content.js` AST symbols | N/A (static map) | FRONTEND note |
| Every non-hub RLS expression verbatim | Optional | Hub covered; rest in DB |

## Honest scores (knowledge memory)

| Layer | Score |
|-------|-------|
| Domain narrative | ~98% |
| Live schema (tables/RPC/FK/trigger/enum/CHECK) | ~98% |
| Hub RLS + storage policies | ~95% |
| Money payload contracts | ~95% |
| Frontend routes + RBAC gates | ~95% |
| Env/deploy **ops confirmation** | ~40% (names yes; live parity is dashboard work) |
| Code↔RPC AST call edges | ~40% (docs + payloads bridge; SQL bodies in migrations) |

**Overall Graphify principal memory: ~95%+ for engineering context.** Soft-launch ops blockers in `SYSTEM_GAPS.md` are intentionally not “graph knowledge.”

## Refresh

```powershell
$env:PATH = "C:\Users\jcuad\.local\bin;$env:PATH"
# After schema change: re-run MCP dumps / scripts/generate-graphify-full-dumps.py then:
graphify update .
```
