# Hakum Auto Care — QA Audit & Revision Checklist Reassessment

> Converted verbatim from `QA.pdf` (`2026-11-29 · @Dikie Kirk`, 16 pages), paired with live codebase/DB verification at commit `744200ed`.

**Verdict in QA Report (judged at `8fe98236`):**
**None of the 33 checklist items could be signed off blindly.**
- **4 Verified · 18 Partially Verified · 10 Failed · 1 Blocked**
- Five failures can disrupt active jobs, crew assignments, or payment — **all five are server-side** and must be fixed before anything else.

**Status Key:**
- **Verified**: observed working in the deployed app or database and matching the checklist.
- **Partially Verified**: real evidence (live UI, live DB state, source, or tests), but the write path was not run end to end on an isolated staging DB.
- **Failed**: a confirmed defect or a direct contradiction of the checklist.
- **Blocked**: cannot be judged until an outside owner decision or staging environment exists.

---

## 1. Environment & Revisions (at Audit Time)

| What | Finding | Evidence |
|---|---|---|
| Local checkout | `f9651460` (27 Nov checklist commit), 11 commits behind GitHub, with uncommitted sidebar-rail and PPF changes | `git rev-parse HEAD`, `git status` |
| GitHub `main` | `8fe98236` (29 Nov 19:52 +08), including 3 checklist SQL files, POS Modify resync, and nav restore (`c1e2ca8f`) *(now at `744200ed`)* | `git log HEAD..origin/main` |
| Deployed build | Inferred `8fe98236` (now `744200ed` · `dpl_8F7C3ViKKQmcKXHWnVKoZ73N3hye`) | Response headers |
| Database | Production Supabase `lybxhpzzqqyqswvuwpxv` — **no Supabase branches / staging DB** | Bundle string, `list_branches` |
| Migration history | `supabase_migrations.schema_migrations` stops at `20261126223000`. The four checklist migrations (`20261127200000`, `20261128203000`, `20261128205500`, `20261128211000`) are **not recorded** even though their functions/triggers/policies are live | Read-only SQL on `pg_proc`, `pg_policy`, `pg_trigger` |
| Tests at `8fe98236` | Lint & build passed; 2,844 pass / 2 env-fail / 1 skipped; no TypeScript `tsconfig`/type-check; browser tests skipped | Scratch worktree run *(subsequently fixed to `2,853/2,853` in `744200ed`)* |

---

## 2. Blockers & Process Risks

1. **No staging or isolated database:** Write tests for Start Service, Mark Redo, Final Checking, Modify, Return to Queue, checkout, Notes save, and Polish booking cannot safely mutate live production without a dedicated Supabase branch / isolated project.
2. **Production mutation script cleanup erased audit trails & left artifacts:** `scripts/e2e-live-mutations.mjs` tested `QATEST9` directly against production and hard-deleted `queue_events`, `pos_handoffs`, `transactions`, and `audit_logs` during cleanup (plus 3 archived `QATEST9` rows remain in `waiting`).
3. **Hardcoded QA default key in repo:** `scripts/e2e-live-mutations.mjs` (`line 30`) includes a hardcoded default fallback for `DEMO_LOGIN_KEY` (`DM0Z_paAUzJ6lcrCZiePE8egqXt_d6ihmGV7XYuWgfU`). Remove the default and rotate `DEMO_LOGIN_KEY`.

---

## 3. Live Role Check Summary (29 Nov, Read-Only)

| Role | Main Nav | Queue / Failed QA | POS |
|---|---|---|---|
| **Super Admin** | 17 modules: the 6 core + 11 extras | Waiting 6, Payment 4, Failed QA 2. Average Waiting Time `"—"` | 4 waiting (`₱14,398`), Modify, Return, Discount (`ABC7643` = `₱2,550 + ₱2,550`) |
| **Admin (Bacoor & Batangas)** | 5 of the 6 (no Floor Insight) + 7 extras | Same counts. `"—"` | Modify, Return. No Discount |
| **Team Lead, Bacoor** | Floor app: Carwash Board, New car, Time clock, Detailing Board | Failed QA 1 (`ZZB0330` only). Avg & Longest wait `"—"`. To pay count hidden | No POS access |
| **Team Lead, Batangas** | Same floor app | Failed QA 1 (`ZZT0321` only). Average Waiting Time `5 min` | No POS access |
| **Operations Lead** | 5 of the 6 + 6 extras (incl. Month KPI) | — | All branches. Modify, Return, Discount |
| **Sales** | Detailing Board, Carwash Board, CRM, Planner, History | — | Refused (`"Lane closed"`) |
| **Crew 1** | Time clock, Tasks, Forms, Advances | Queue refused | Refused |
| **Marketing** | CRM, Detailing Board, Planner Board, Alerts | — | Refused (Floor Insight refused) |
| **Investor (Bacoor)** | Carwash Queue, Detailing, POS, Rewards, Financials | — | View only, Bacoor. No Modify/Return/Charge |

### Additional Read-Only Observations
- **Average Waiting Time hidden (`> 1,440 min`):** `src/queue/daylightPresentation.js` hides any wait > 24 hours as `"—"`. Bacoor has 18 non-archived stale `Waiting` tickets (Aug 10 – Nov 18), hiding both Avg Wait and Team Lead Longest Wait. Batangas shows `5 min`.
- **Unit mismatch:** Floor Insight counts booking lines (`Waiting 9`, `For Payment 5`), while Queue Board and POS count visits (`6` and `4`).
- **Collapsed sidebar rail at `820 px`:** Collapsed sidebar shows clipped single letters beside icons and two logo marks (`OperationsLayout.jsx` / `ops-daylight.css`).
- **RLS gap vs UI gate:** App UI blocks Sales, Crew, and Marketing from POS, **but** live RLS policy `bookings_Operational staff update` lets them update `bookings` directly.
- **Operations Lead counter scope:** Has Discount + all-branch POS access whereas Branch Admin does not.

---

## 4. Fix First (Items 1–10 — Critical Priority Order)

1. **`admin_override_queue_status` skips crew rule & status state machine (Items 2.3, 2.4, 2.7, 4.4):**
   - Runs as `SECURITY DEFINER`, so `require_present_crew_on_start()` checks `current_user <> 'authenticated'` and returns early (allowing crewless tickets into `in_progress`).
   - `PosPage.handleReturnToQueue` defaults to `'in_progress'` instead of `'final_checking'`.
   - No `prior_status -> next_status` transition guard: updates completed/cancelled lines in a `visit_group_id`, and allows `admin` / `team_lead` to jump straight to `'for_payment'`.
   - **Fix:** Explicit allowed transition table; reject `completed` / `cancelled` bookings and exclude terminal lines inside visits; call `visit_has_present_crew()` inside the RPC before entering `in_progress`; disallow setting `for_payment` from override; default POS `Return to Queue` to `'final_checking'`.
2. **Any operational staff role can rewrite booking price/service/status in DB (Items 4.1, 7.5):**
   - `bookings_Operational staff update` (created in `20261127200000`) includes `staff`, `sales`, `detailer`, `marketing` alongside managers via permissive policy union.
   - **Fix:** Drop/narrow that policy; enforce Modify roles in RPC + trigger rejecting direct client price/service/status tampering by unauthorized roles.
3. **POS can collapse a multi-line visit's charges into one line on query error (Item 4.2):**
   - `PosPage.jsx` L1129–1135 (`siblings` query) ignores `{ error }`. If the query errors, `buildVisitHandoffCartLines` falls back to 1 cart line showing the whole visit amount.
   - **Fix:** Check `error` explicitly, abort/warn cashier to reload, and block checkout when `sum(cart_visit_lines) !== handoff.amount_minor`.
4. **Crew exemption changed silently (Items 2.1, 7.5):**
   - `20261013090000` exempted `('package', 'ppf')`. `20261128205500` changed this to `('ppf', 'detailing')`, making 5 wash packages (`Basic`, `Deluxe`, `Express`, `Paint Maintenance`, `Paint Refresh`) require crew while 12 detailing SKUs remain exempt.
   - **Fix:** Owner confirms exact crew-exempt list; store in one shared constant used by both DB trigger/RPC and UI (`crewRequiredForPayCategory`).
5. **Average Waiting Time uses two formulas + 24h `"—"` cap + 18 stale Bacoor tickets (Item 2.2):**
   - Queue averages live + started waits (`averageWaitingMinutes` in `daylightPresentation.js`, caps at `1440` min -> `"—"`). Floor Insight averages only started rows (`waiting_at -> in_progress_at`, `averageWaitMinutes` in `kpiPart8.js`).
   - **Fix:** Unify on agreed window (today per branch), exclude pre-window stale backlog (or archive the 18 stale Aug–Nov Bacoor tickets per owner approval), and remove the 24h `"—"` cap.
6. **Record migration history:**
   - Mark `20261127200000`, `20261128203000`, `20261128205500`, `20261128211000` applied (`supabase migration repair`) so `supabase db push` does not replay broken trigger SQL from Nov 27.
7. **Completed coating bookings history audit (Item 6.1):**
   - Unfiltered `UPDATE public.bookings` in `20261127200000` touched completed historical coating rows (`updated_at` Nov 27–28). Verify against backup if original `service_id` needs restoration.
8. **Navigation scope vs collapsed rail clipping (Items 1.1–1.4):**
   - `c1e2ca8f` restored 11 extra links alongside the 6 core modules; collapsed rail at 820px clips labels / shows 2 logos.
   - **Fix:** Owner confirms exact sidebar grouping (e.g. 6 primary modules + collapsed **"More"** group) + fix 820px icon-rail CSS.
9. **Reset `docs/REVISION_QA_CHECKLIST.md` honesty status (Item 7.7):**
   - Replace premature `[x]` sweep with accurate verified/partial/failed/blocked tracking until fixes + staging retest pass.
10. **Stop production write-test audit deletion & rotate `DEMO_LOGIN_KEY`:**
    - Remove hardcoded `DM0Z_...` default in `scripts/e2e-live-mutations.mjs`, stop hard-deleting `audit_logs` on production, and gate write E2E to non-prod/staging unless explicitly targeting sandbox data.

---

## 5. Checklist Item-by-Item Status Matrix (from `QA.pdf`)

| # | Expected | Audit Status | Key Finding |
|---|---|---|---|
| 1.1 | Retain 6 main modules | **Failed** | `c1e2ca8f` restored 11 extras across sidebars |
| 1.2 | Remove unnecessary links/UI | **Failed** | Extra top-level links returned |
| 1.3 | Remove non-functional buttons | **Partially Verified** | `uiDeadControls` passes; collapsed 820px rail still clips labels |
| 1.4 | Simpler interface | **Failed** | Clipped labels & double brand mark at 820px; >6 primary links |
| 2.1 | Existing queue works; only requested changes | **Partially Verified** | Crew exemption changed silently from `package/ppf` to `ppf/detailing` |
| 2.2 | Average Waiting Time restored | **Failed** | Different formulas (`daylightPresentation` vs `kpiPart8`), >24h hidden as `"—"`, 18 stale Bacoor rows |
| 2.3 | Prevent In Progress without crew | **Failed** | Trigger passes when direct; `admin_override_queue_status` SECURITY DEFINER bypasses trigger |
| 2.4 | In Progress hides Start Service | **Partially Verified** | UI hides Start Service; override keeps stale `in_progress_at` |
| 2.5 | Final Checking at right stage | **Partially Verified** | Historical DB events verified; staging UI walk pending |
| 2.6 | Option to change assigned service | **Partially Verified** | Unit sync tests pass; full multi-line reload test on staging pending |
| 2.7 | Consistent statuses & actions | **Failed** | Override has no source-state check, touches terminal rows, allows `for_payment` jump |
| 3.1 | Button reads Mark Redo | **Verified** | Confirmed live |
| 3.2 | Redo appears in Failed QA | **Partially Verified** | Live board matches open DB `redo` rows; trigger->reload pending on staging |
| 3.3 | No missing Failed QA vehicles | **Verified** | Branch-scoped Team Leads & All-branch Super Admin match DB counts |
| 3.4 | Redo returns to Final Checking | **Partially Verified** | Verified in DB history + `744200ed` mutation run; staging UI retest needed |
| 4.1 | Authorized Modify access in POS | **Partially Verified** | App UI RBAC accurate, but DB RLS policy widens `bookings` UPDATE to Crew/Sales/Marketing |
| 4.2 | No hidden unitemized charges | **Failed** | `PosPage` ignores sibling `bookings` query error and collapses into 1 line |
| 4.3 | Full itemized breakdown | **Partially Verified** | Breakdown block exists; needs multi-item + product qty + voucher + discount test on staging |
| 4.4 | Return unpaid job from POS to queue | **Failed** | Defaults to `in_progress` bypassing crew/unpaid checks |
| 4.5 | Corrected jobs return without duplicate charges | **Partially Verified** | Zero live duplicates; prior `QATEST` run wiped logs |
| 4.6 | Queue & POS For Payment count parity | **Partially Verified** | Live counts agree (`4 = 4`); retest across full return/resend loop needed |
| 5.1 | Simple Notes feature | **Partially Verified** | Inserts cleanly (`note_type='general'`); cross-role reload confirmation needed |
| 5.2 | No Like/Dislike/General categories | **Verified** | Picker & category badges removed |
| 6.1 | Duplicate coating fixed | **Partially Verified** | Zero active duplicates; 97+ completed coating rows have Nov 27-28 `updated_at` |
| 6.2 | Polish display, price & workflow | **Blocked** | Prices (`₱2,500–₱4,500`) & category (`general` vs `detailing`) need owner sign-off |
| 7.1–7.4 | Affected files, controls, roles & sync | **Partially Verified** | Read-only checks pass; write verification requires staging |
| 7.5 | Existing working behavior not broken | **Failed** | Crew exemption, permissive RLS, completed coating update, nav scope contradictions |
| 7.6 | Lint, type-check, build, functional tests | **Partially Verified** | Lint, build & `2,853/2,853` tests pass at `744200ed`; no TS `tsconfig` type-check |
| 7.7 | Nothing marked done prematurely | **Failed** | `docs/REVISION_QA_CHECKLIST.md` marked all 33 items `[x]` ahead of staging verification |
| 7.8 | Document unresolved issues & blockers | **Verified** | Documented in `QA.pdf` and this report |

---

## 6. Open Decisions for the Owner (Before Shipping Fixes)

1. **Sidebar & Navigation (1.1–1.4):** Tuck the secondary admin modules under a collapsed **"More"** group so ONLY the **6 primary modules** sit at top level, OR keep the restored flat sidebar links?
2. **Crew-Exempt Services (`pay_category` rule, 2.1):** Should `package` wash packages remain crew-required (`only ppf/detailing exempt`), OR restore `package` + `ppf` (exempting wash packages from the crew rule like before Nov 27)? And should `1 Step Detailing`, `3 Steps Detailing`, `Interior Deep Cleaning`, `Interior Full Detailing`, `Polish` (`pay_category = 'general'`) require crew?
3. **Polish Service Pricing & Category (6.2):** Approve `₱2,500 / ₱3,000 / ₱3,500 / ₱4,500` (small→XL) and confirm whether `Polish` stays `general` (requires crew) or moves to `detailing`.
4. **POS Modify RBAC & Operations Lead Counter Scope (4.1):** Confirm exact Modify roles (and whether `Operations Lead` should keep counter discount + all-branch access over `Branch Admin`).
5. **Waiting Time Window & 18 Stale Bacoor Tickets (2.2):** Unify Queue & Floor Insight on today's per-branch tickets, remove the 24h `"—"` hide cap, and confirm archiving the 18 stale Bacoor `Waiting` tickets (Aug 10 – Nov 18).
