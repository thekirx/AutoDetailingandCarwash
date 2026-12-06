# Critical RLS policies

> 10 nodes · cohesion 0.20

## Key Concepts

- **Critical RLS policies** (8 connections) — `docs/GRAPHIFY_DB_DETAIL.md`
- **Hakum — live columns + RLS policy names (Graphify gap fill)** (4 connections) — `docs/GRAPHIFY_DB_DETAIL.md`
- **Key table columns** (1 connections) — `docs/GRAPHIFY_DB_DETAIL.md`
- **queue_assignments / planner / products / settings** (1 connections) — `docs/GRAPHIFY_DB_DETAIL.md`
- **RPC-only (0 policies, intentional)** (1 connections) — `docs/GRAPHIFY_DB_DETAIL.md`
- **sales / sale_line_items / pos_handoffs** (1 connections) — `docs/GRAPHIFY_DB_DETAIL.md`
- **services / service_size_prices** (1 connections) — `docs/GRAPHIFY_DB_DETAIL.md`
- **shift_close_reports / payroll_runs / expenses** (1 connections) — `docs/GRAPHIFY_DB_DETAIL.md`
- **staff / customers / vehicles / catalog** (1 connections) — `docs/GRAPHIFY_DB_DETAIL.md`
- **Write paths that bypass table INSERT policies** (1 connections) — `docs/GRAPHIFY_DB_DETAIL.md`

## Relationships

- [bookings](bookings.md) (1 shared connections)
- [Principal Graphify Doc Index](Principal_Graphify_Doc_Index.md) (1 shared connections)

## Source Files

- `docs/GRAPHIFY_DB_DETAIL.md`

## Audit Trail

- EXTRACTED: 11 (100%)
- INFERRED: 0 (0%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*