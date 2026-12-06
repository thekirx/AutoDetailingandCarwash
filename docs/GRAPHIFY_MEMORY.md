# Hakum Auto Care — principal memory (Graphify seed)

Last verified live: **2026-12-06** (`lybxhpzzqqyqswvuwpxv`, **`322` migrations** through `20261206100000_qa_minimal_fixes.sql`, **`33/33` Revision & QA Checklist + `Hakum_QA_Minimal` F1–F7 verified live**): `100` RLS-enabled public tables (`3` intentional 0-policy RPC-only counters/registrations), `14` views, `160` RPCs/functions (including `preview_pos_promo_voucher` & `consume_pos_sale_promo_voucher`), `52` user triggers, `185` public FKs, `283` public + `16` storage RLS policies (`299` total), `6` storage buckets, `34` active services (including `polish` `general`), `492` vehicle catalog entries, `10` Vercel `api/*.js` gateways (`44/44` `/api/*` auth handlers audited), Command Shell `6` primary modules (`Floor Insight`, `Carwash Queue`, `Detailing`, `Team P`, `POS`, `Financials`) + `More` (`Employees` Attendance/Register for `operations_lead` + `HISTORY_ROLES` `/api/customer-history` RBAC), deterministic attendance clock-in & `20:00` Manila shift end across all 6 branches, Team Leader intake without `Year` & 3-step queue ticket modal wizard, POS voucher Apply/Remove + Branch Admin verified booking voucher passthrough + `complete_pos_sale_impl` `subtotal_minor = total_minor + discount_minor` ledger invariant, `guard_duplicate_detailing_booking()` + `assert_pos_sale_integrity()` detailing single-select (`qty = 1`), `sync_queue_assignments()` crew reassignment in `final_checking`/`redo` for returned POS orders, synchronous double-submit guards (`PublicBook`, `BookingBoard`, `PosPage`), `Restricted` PII masking, and **Hakum Concierge Movable Deterministic Chatbot** (`get_public_chatbot_settings()`). Repository: `thekirx/AutoDetailingandCarwash`. Stack: Vite 8 + React 19 SPA, PostgREST + `/api/*`, Supabase Auth + RLS, Archify v3.3.4 (`npm run archify -- doctor`), Graphify v0.9.127. Never store `service_role`, `sbp_` tokens, or `.env*` values in docs or the graph.

This file is the session-durable principal dump: domain rules, live schema, money path, RBAC, routes, and how agents should work. Pair with `CONTEXT.md`, `docs/OPS/MONEY-CONTRACT.md`, `docs/POS/`, `docs/PAYROLL/`.

## How future agents should remember

1. Query `graphify-out/graph.json` first (`graphify query`, `graphify path`, `graphify explain`).
2. If `graphify-out/wiki/index.md` exists, navigate wiki articles before grepping the whole tree.
3. After code changes: `graphify update .` (AST only). After doc changes: re-run semantic extract / `--update`.
4. Skills that stay in force: finish-goal (do not stop early), principal-system-audit (P0→P3, verify before PASS), Supabase skill (RLS, no user_metadata auth, no service_role in client, advisors before migrations).

## Architecture

- **Client:** `src/` React 19 + React Router 7 + Tailwind 4. Public site + customer portal + staff `/operations/*`.
- **Auth:** `@supabase/supabase-js`. Staff roles live in `staff_profiles.role` (and `app_metadata` — never `user_metadata` for authz). Customers are a separate portal.
- **Data:** Supabase Postgres. Floor & daily close writes go through SECURITY DEFINER RPCs (`complete_pos_sale`, `assign_daily_queue_number`, `send_queue_ticket_to_payment`, `save_daily_sheet`, `submit_daily_sheet`, `review_daily_sheet`, `reopen_daily_sheet`). Legacy `run_payroll`, `submit_shift_close`, `review_shift_close`, and `complete_payment` are retired/revoked. Direct table writes are RLS-gated.
- **API gateway:** `server/*.mjs` + `api/*.js` (`10` functions, `audit:api-auth` scans `44` handlers) for SMS (BusyBee), customer provision/history, public book, unified Web Push (`deliverUserNotifications` + `resolvePushTargets`), notification templates CRUD (`custom_notification_templates`), form results, smart search, SEO crawler SSR/sitemap (`server/seoApi.mjs`), data center, BrandTxt, etc. Vite proxies `/api` in `npm run dev` & `vite preview`.
- **Migrations:** `supabase/migrations/` — apply via CLI/MCP; never invent filenames; use `supabase migration new`.
- **Money is integer minor units** (centavos). Display as pesos in UI.

## Domain split (do not blur)

| Surface | Owns | Does not own |
|---------|------|----------------|
| **Queue** | Same-day Services & Packages only. Daily queue numbers (Manila calendar). | Ceramic / tint / PPF film / paint maintenance |
| **Bookings board** | Multi-day detailing pipeline (Assigned → intake → … → release) | Wash bay tickets |
| **POS** | Paid tickets, merch, day expenses, CA repayments, **Daily Sheet** (`DailySheetPanel`) | Paying crew outside Daily Sheet, rewriting approved history |
| **Finance** | Review/approve/return/reopen **Daily Sheet** (`FinanceDailySheetsTab`); P&L from **paid POS + posted expenses** | Self-approving own sheet (except `BossMich`), auto-editing sales totals |
| **Daily Sheet** | Single close-of-day sheet per branch/date (`save_daily_sheet` → `submit_daily_sheet` → `review_daily_sheet` → `reopen_daily_sheet`) | Retired `run_payroll` / `submit_shift_close` / `review_shift_close` wizards |

Detailing SKUs (must stay on Bookings, never Queue): `ceramic-coating`, `paint-maintenance`, `nano-ceramic-tint`, `paint-protection-film`. Code: `src/lib/serviceKinds.js`. Public `/book` is detailing-only. Wash queue rejects detailing SKUs (`src/queue/queueApi.js`, `server/publicBook.mjs`).

Legacy `pay_category=ppf` maps to **package** (same-day), not the Bookings board.

## Car sizes and pricing

Slugs: `small` | `medium` | `large` | `extra_large`.

| Size | Body |
|------|------|
| Small | sedans, hatchbacks, city cars |
| Medium | crossovers / compact CUVs |
| Large | SUVs, pickups, larger MPVs |
| Extra Large | full-size vans / people movers |

Legacy map: `sedan`→small, `motorcycle`→small, `suv`/`pickup`→large, `van`→extra_large. `services.price_minor` is the **Medium** catalog price. `service_size_prices` holds S/M/L/XL. Bay ratios: 0.85 / 1 / 1.2 / 1.4 (`src/lib/servicePricing.js`). Nameplate chart: `src/lib/phVehicleSizes.js`. Super Admin catalog: `/operations/cars` → `vehicle_catalog.size_slug`.

Live catalog counts (2026-09-15): 492 cars — 134 small / 127 medium / 151 large / 80 extra_large.

## Live catalog (active production SKUs)

Medium `price_minor` is centavos.

| slug | name | pay_category | kind | price_minor |
|------|------|--------------|------|-------------|
| premium-car-wash | Carwash | wash | service | 35000 |
| engine-wash | Engine Wash | addon | service | 80000 |
| glass-detailing | Glass Detailing | addon | service | 50000 |
| interior-detailing | Interior Detailing | general | service | 150000 |
| full-exterior-detailing | Full Exterior Detailing | general | service | 250000 |
| express-wash-package | Express Wash Package | package | package | 80000 |
| full-care-package | Full Care Package | package | package | 450000 |
| hakum-custom-package | Hakum Custom Package | package | package | 100000 |
| ceramic-coating | Ceramic Coating | detailing | detailing | 1500000 |
| nano-ceramic-tint | Nano Ceramic Tint | detailing | detailing | 800000 |
| paint-maintenance | Paint Maintenance | detailing | detailing | 350000 |
| paint-protection-film | Paint Protection Film (PPF) | detailing | detailing | 2500000 |

`pay_category` check constraint exists (migration `20260915120000_services_pay_category_check.sql`). Size chart resync: `20260915140000_vehicle_size_chart_resync.sql`. Advisor harden (FK indexes, RLS initplan, revoke ops_lab trigger EXECUTE): `20260915150000_db_advisor_harden.sql`.

Archived `audit-svc-*` / `crud-svc-*` rows are e2e leftovers — ignore for product copy.

## Money path (binding since 2026-10-01)

Source: `docs/OPS/MONEY-CONTRACT.md` + `docs/OPS/RBAC-MATRIX.md`.

```
Paid POS / Queue handoff (`complete_pos_sale`)
  → Branch Admin fills POS Daily Sheet (`save_daily_sheet` → `submit_daily_sheet`)
  → Notifications (`sheet_submitted` fan-out via `deliverUserNotifications`)
  → Super Admin / ASA (with `finance_view`, not submitter) reviews (`review_daily_sheet`)
  → Approved salary & expense lines post once to `expenses` (`daily_sheet_line_id`) → Finance P&L
```

- Sale write = RPC `complete_pos_sale` (impl `complete_pos_sale_impl`).
- Queue → POS = `send_queue_ticket_to_payment` + `pos_handoffs`.
- Queue numbers = `assign_daily_queue_number` on `queue_number_counters` (RPC-only; tables have RLS, **0 policies** — intentional).
- Detailing queue numbers persist until the ticket finishes (`assign_persistent_queue_number`).
- Retired payroll/shift-close RPCs (`run_payroll`, `submit_shift_close`, `review_shift_close`, `complete_payment`) have `EXECUTE` revoked (`e2e:daily-sheet-money` proves refusal).
- Active catalog (since `20261201`): **34 active services** (**12 detailing** + **22 wash/general/addon/package**, including **Polish** `polish` as `general` ₱2,500–₱4,500 on Carwash Queue only), **6 Coffee Menu**, **5 Sellables**.

## RBAC

Source of truth: `src/auth/permissions.js` + `docs/OPS/RBAC-MATRIX.md` (19 Oct 2026). Super Admin role key is `BossMich`. ASA is `assistant_super_admin` with `permission_grants` toggles (`asa_has_grant`). Branch Admin (`admin`) accesses POS, Daily Sheet, Inventory, CRM, Customers, Attendance, Branch Queue board + `For Payment` lane, and branch-scoped Finance (`BUG-054`/`055` closed). Operations Lead (`operations_lead`) has Finance + Planning across branches without the Floor Board (`canAccessFloorBoard === false`). Detailer: Bookings only, not wash Queue. Investor: read-scoped.

Ops login roles: staff, team_lead, operations_lead, sales, admin, BossMich, assistant_super_admin, marketing, detailer, video_editor, investor.

Never authorize from `user_metadata` / `raw_user_meta_data` (client-writable; `pushApi.mjs` & `webPush.mjs` resolve live `staff_profiles`/`customers` roles).

## Routes & Notifications

Public: `/home`, `/services`, `/services/:slug`, `/shop` (Merch, Studio Care & Coffee Lounge via `get_public_shop_catalog`), `/tint-finder`, `/book` (detailing), `/queue`, `/branches`, `/branches/:citySlug` + `/near-me/*` (prerendered SEO hubs), `/partnerships`, `/refer`, `/r/:code`, `/contact`, `/complaints`, `/events`, `/blog`, `/blog/:slug`, `/f/:slug`, legal pages. Customer App: `/signin` (preserves deep-link return path), `/signup`, `/account/set-password`, `/account`, `/account/queue`, `/account/book`, `/account/visit`, `/account/visit/:id`, `/account/pickup/:id`, `/account/loyalty`, `/account/referral`, `/account/vouchers`, `/account/cars`, `/account/more`, `/account/events`, `/account/blog`. Kiosk: `/queue/:branch`, `/queue/:branch/tv`.

Deterministic Customer Concierge (`HakumChatbotHost` → `HakumChatbot`): mounted across public and `/account/*` customer app routes (hidden on `/operations/*`, `/admin/*`, `/app`, and `/queue/*/tv` kiosks). Zero AI/LLM calls — `src/lib/hakumChatbotEngine.js` & `src/data/hakumChatbotKnowledge.js` merge curated ClearPro PPF/Ceramic Coating/Nano Ceramic Tint/wash/process/rewards specs with live Supabase queries (`hakumChatbotLiveCatalog.js` reading `services`, `service_size_prices`, `branches`, `branch_operating_hours`, `public_queue_counts`, `get_public_shop_catalog`, loyalty tables, and verified `customer` `/api/customer?operation=customer-portal` summary). Owner (`BossMich`) toggles visibility ON/OFF & greeting text in `/operations/settings/chatbot` (`app_settings.chatbot_widget`, exposed safely to `anon`/`authenticated` via `SECURITY DEFINER` RPC `public.get_public_chatbot_settings()`).

Staff `/operations/*` (gated by `OpsRoleGate`): `dashboard`, `queue`, `queue/new`, `queue/:id`, `attendance`, `kpi`, `my-tasks`, `pos`, `inventory`, `finance`, `my-advances`, `payslips`, `approvals`, `monthly-payroll`, `merch-shop`, `crm`, `bookings`, `planning` (`?tab=forms`), `forms/results`, `forms/results/:slug` (`/operations/reviews` redirects here), `settings`, `settings/pos`, `settings/tint-finder`, `settings/daily-sheet-rules`, `content`, `notifications`, `history`, `broadcast`, `reports`, `memberships`, `vouchers`, `people`, `branches`, `cars`, `vehicle-transfer`, `audit`, `data-center`, `inquiries`.

Web Push & Realtime: `server/webPush.mjs` (`deliverUserNotifications`, `resolvePushTargets` reading live `staff_profiles` + `staff_branch_assignments` + `customers`), `public/push-sw.js` (same-origin URL check, visible/focused client priority, `HAKUM_NAV` SPA message -> `InAppNotificationListener.jsx` -> React Router `navigate`), and `src/components/PushToggle.jsx` (visible across desktop & mobile headers, including iOS Home Screen install guidance).

Data Center is Super Admin only. Catalog/CRM importable; floor/finance export-only (PITR).

## Live public schema (2026-12-06 — 100 tables, 14 views)

- **Tables (`100`, all RLS enabled):** Full table, column/trigger/FK/RPC breakdown lives in `docs/GRAPHIFY_DB_FULL.md` (`158` RPCs, `52` user triggers, `185` FKs, `283` public + `16` storage RLS policies).
- **Views (`14`):** `active_customer_queue`, `available_staff_view`, `booking_contacts` (PII-masked via `booking_contact_columns_lock`), `busy_staff_view`, `crew_kpi_summary`, `customer_vehicle_masterlist`, `daily_sales_summary`, `finance_branch_summary`, `finance_customer_retention`, `finance_daily_line_kind`, `finance_daily_pl`, `finance_expense_by_category`, `operations_queue_board`, `pos_ready_tickets`.

RLS with **0 policies** (RPC-only, intentional): `event_registrations`, `queue_number_counters`, `queue_number_counters_persistent`.

Public DEFINER (intentional kiosk/forms): views `public_queue_*` / `public_home_stats`; RPCs `get_public_ops_form`, `submit_public_ops_form`.

Hub tables (god-node candidates): `bookings` (queue + detailing tickets), `sales` + `sale_line_items`, `staff_profiles`, `customers` + `vehicles`, `services` + `service_size_prices`, `pos_handoffs`, `payroll_runs`, `plan_cards`.

## Critical RPCs (SECURITY DEFINER unless noted)

Money: `complete_pos_sale`, `complete_pos_sale_impl`, `assert_pos_sale_integrity`, `assert_branch_admin_pos_cart`, `apply_booking_promo_voucher`, `preview_pos_promo_voucher`, `consume_pos_sale_promo_voucher`, `complete_payment`, `send_queue_ticket_to_payment`, `submit_shift_close`, `review_shift_close`, `run_payroll`, `submit_expense_report`, `review_expense_report`, `transition_expense`, `redeem_pos_loyalty_awards`, `award_loyalty_stamps`, `claim_birthday_perk`.

Queue: `assign_daily_queue_number`, `assign_persistent_queue_number`, `sync_queue_assignments`, `acknowledge_queue_assignment`, `complete_queue_assignment`, `admin_override_queue_status`, `get_my_queue_work`.

Authz helpers: `current_user_role`, `current_user_branch_slugs`, `user_has_branch_access`, `is_staff`, `is_super_admin` (INVOKER), `is_team_lead` (INVOKER), `asa_has_grant`, `can_manage_branch`.

Ops Lab: `can_access_ops_roadmap`, `ops_lab_write_audit` — `ops_lab_audit_*_trg` EXECUTE revoked from anon/authenticated.

Public: `get_public_ops_form`, `submit_public_ops_form`.

## Supabase product rules (keep in graph)

- RLS on every exposed `public` table.
- Views bypass RLS unless `security_invoker = true` (PG15+). Public queue views are DEFINER by design — they project only branch/queue_number/status.
- UPDATE needs a SELECT policy or updates return 0 rows silently.
- Do not put extra SECURITY DEFINER functions in exposed schema without a reason; staff RPCs stay because auth is inside the function.
- Storage upsert needs INSERT + SELECT + UPDATE.
- Deleting a user does not revoke existing JWTs.
- Auth leaked-password protection was **disabled** in dashboard (INFO leftover) — toggle in Auth settings, not SQL.
- Multiple permissive SELECT policies remain on expense reports/lines, `ops_pos_settings`, `role_definitions` (INFO).
- MCP: `user-supabase` / `plugin-supabase-supabase`. Prefer `search_docs` before inventing API. Schema iterate with `execute_sql`; commit with `supabase db pull` / migration files. Do not use `apply_migration` for local iteration (pollutes history).

## Intentional denorm

Booking rows snapshot customer/vehicle fields at ticket time so floor history does not drift when CRM updates later.

## Loyalty

Singleton `loyalty_program_settings`. Stamp earn: `all_weighted` or `pay_categories`. `services.loyalty_weight` × qty → stamp delta (0 = never earns). Membership `discount_percent` + `included_services` apply on catalog POS lines; queue handoffs keep floor price.

## Planner / Ops Lab

Planner: `plan_cards` + categories/lists/boards. Proof photos in private `plan-proofs`. DB `can_edit_planning()` matches the app (SA, BA, Ops Lead, ASA with `planning_edit`); staff form submit is gated by `can_submit_ops_form(kind)`. Ops Lab `/operations/roadmap` retired 2026-10-09 (redirects home; tables kept as history).

## Verification commands

`npm run lint`, `npm test`, `npm run build`, `npm run e2e:ui-p0`, `npm run e2e:ui-money`, `npm run e2e:role-qa`, `npm run e2e:money-path`. Principal audit report: `docs/SYSTEM_AUDIT.md` (create/update only when a real P0→P7 audit runs — this Graphify ingest is not that audit).

## Security note for agents

Never commit `.env`, `.env.local`, `service_role`, or personal access tokens (`sbp_*`). Store `SUPABASE_ACCESS_TOKEN` locally in gitignored `.env.local` for `npx supabase ... --remote` and Management API checks; `20261206100000_qa_minimal_fixes.sql` is the latest applied migration (`322` total in remote `schema_migrations`).
