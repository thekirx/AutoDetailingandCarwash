# Graphify seams — machine facts principals re-ask for

Verified live **2026-12-06** (`321` migrations through `20261203100000`). Names only — never paste secret values. Complements `GRAPHIFY_MEMORY.md` / `GRAPHIFY_WORKFLOWS.md` / `GRAPHIFY_DB_DETAIL.md`. Gap analysis: `GRAPHIFY_GAPS.md`.

## Env names (from `.env.example`)

| Name | Surface |
|------|---------|
| `VITE_SUPABASE_URL` | SPA |
| `VITE_SUPABASE_ANON_KEY` | SPA |
| `VITE_DEMO_PASSWORD_*` | Local `.env` only: demo chips (`vite dev` only) + QA scripts; never on Vercel |
| `SUPABASE_URL` | Server `/api` |
| `SUPABASE_ANON_KEY` | Server |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only |
| `SUPABASE_SECRET_KEY` | Server (`sb_secret_…`) |
| `BUSYBEE_API_BASE_URL` | SMS (BrandTxt `https://app.brandtxt.io`) |
| `BUSYBEE_API_KEY` / `BUSYBEE_CLIENT_ID` / `BUSYBEE_SENDER_ID` | SMS |
| `OWNER_SMS_PHONE` / `ENABLE_OWNER_SMS` | Legacy only — product default **no owner SMS**; customer outbound reminders only |
| `VITE_VAPID_PUBLIC_KEY` / `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Web push |
| `RESEND_API_KEY` / `RESEND_FROM` | Finance quotations |

Ops still required outside git: Auth SMTP templates, Vercel↔local name parity, BrandTxt IP allowlist, leaked-password protection toggle.

## Vercel / Vite `/api` entrypoints

Disk `api/*.js` gateways (`10` total, under Hobby `12` cap): `bookings`, `busybee-relay`, `customer`, `data-center`, `demo-login`, `finance`, `notifications`, `public-inquiry`, `seo`, `staff`. Impl lives mainly in `server/*.mjs`; Vite `attachHakumApis` mirrors in dev. `npm run audit:api-auth` scans `44` handlers.

Note on Vercel `vercel.json`: `"cleanUrls": true` is paired with SPA fallback `"destination": "/index"` (not `"/index.html"`), plus bot SSR rewrites to `/api/seo` and `"/(api|operations|app|account)/(.*)"` `X-Robots-Tag: noindex, nofollow`.

## Critical money RPC signatures (live)

| Function | Args |
|----------|------|
| `complete_pos_sale` | `payload jsonb` |
| `complete_pos_sale_impl` | `payload jsonb` |
| `send_queue_ticket_to_payment` | `input_booking_id uuid` |
| `save_daily_sheet` | `payload jsonb` |
| `submit_daily_sheet` | `p_sheet_id uuid, p_over_short_note text` |
| `review_daily_sheet` | `payload jsonb` |
| `reopen_daily_sheet` | `payload jsonb` |
| `assign_daily_queue_number` | `p_branch text, p_queue_date date` |
| `assign_persistent_queue_number` | `p_branch text` |
| `sync_queue_assignments` | `input_booking_id uuid, input_staff_ids uuid[]` |
| `review_expense_report` | `payload jsonb` |
| `redeem_pos_loyalty_awards` | `payload jsonb` |

Payload field shapes: see `docs/GRAPHIFY_MONEY_PAYLOADS.md` (and `docs/POS/*`, `docs/PAYROLL/*`).

Full RPC args + triggers + FK map: `docs/GRAPHIFY_DB_FULL.md`.
Hub RLS + storage: `docs/GRAPHIFY_RLS.md`.
Frontend routes / allowRoute: `docs/GRAPHIFY_FRONTEND.md`.

## Full public RPC/function inventory (158)

Full alphabetical table of all **158** public functions/RPCs (with arguments, return types, and SECURITY DEFINER/INVOKER classification) is in `docs/GRAPHIFY_DB_FULL.md`.

Live counts: **158** functions/RPCs, **185** FKs, **283** public + **16** storage RLS policies (**299** total), **52** user triggers, **100** public tables, **14** views.

## Hub FK pairs (top fan-in)

- `bookings` → `customers` (4), `auth.users` (2), `staff_profiles` (2), `branches`, `services`, `vehicles`
- `queue_assignments` → `auth.users` (2)
- `shift_close_reports` → `auth.users` (2)
- `expense_reports` → `auth.users` (2)
- `vehicles` → `branches` (2)
- `customer_memberships` → `customers`, `membership_tiers`
- `expense_report_lines` → `expense_reports`, `expense_categories`, `expenses`
- Ops Lab: `ops_lab_*` / `ops_roadmap_*` → `staff_profiles`

## Storage buckets (6 live)

| Bucket | Public |
|--------|--------|
| `content-media` | yes |
| `vehicle-photos` | yes |
| `booking-updates` | no |
| `daily-sheet-receipts` | no |
| `plan-proofs` | no |
| `pos-announce-clips` | no |

## Refresh recipe

```powershell
$env:PATH = "C:\Users\jcuad\.local\bin;$env:PATH"
graphify update .   # after src/ pulls
# After editing these GRAPHIFY_*.md files, run assistant /graphify --update for semantic nodes
```
