# Hakum Auto Care — Developer QA Plan & Verification Checklist (`Hakum_QA_Minimal`)

- **Source Document:** `Hakum_QA_Minimal.pdf` (`Developer QA checklist | 3 December 2026`, `Hakum Auto Care · Queue, POS, Attendance & Detailing`)
- **Prepared:** 2026-12-06
- **Baseline Commit:** `0feb2db8` (`main` synced with `origin/main`)
- **Production Targets:** `https://www.hakumautocare.com` / `https://hakumauto.vercel.app` · Supabase `lybxhpzzqqyqswvuwpxv`
- **Methodology:** Strict TDD (`/tdd`: Red → Green → Regression check), Evidence-Based Verification (`/verify`), Security & Logic Audit (`/find-bugs`), Knowledge Graph Sync (`/graphify`), and Architecture Diagnosis (`/archify`).

---

## 0. Non-Negotiable Preservation Rules (17 Accepted Checks)

All 17 already-accepted checks from `Hakum_QA_Minimal.pdf` Section `01 Completed` **MUST be preserved without regression**:

- [ ] **P1 · Navigation & menu cleanup** — role-appropriate navigation items, clean sidebar hierarchy.
- [ ] **P2 · Queue order, branch isolation, crew eligibility, start/return/restart & Final Checking** — FIFO ordering, strict branch scoping, present/late crew gating, Final Checking gate (`Team Lead` only pushes to payment via `canPushFinalCheckToPayment`).
- [ ] **P3 · Redo labeling, visibility & return** — Failed QA / Redo lane visibility (`canViewRedoLane`, `canMarkFailedQa`) and return path.
- [ ] **P4 · POS permissions, line items & unpaid-order return** — Branch Admin merch/coffee-only rule, locked queue handoff lines, working POS-to-Queue return (`Return to Queue`).
- [ ] **P5 · Working regular POS discount** — `applyAdHocDiscount` (percent & flat pesos with 3+ char reason) MUST remain intact and reconciled.
- [ ] **P6 · Feedback category removal** — removed feedback category stays absent.
- [ ] **P7 · Role/branch permissions & existing workflow regression** — all existing unit (`2959+` tests), auth audit (`44/44` endpoints), and Archify boundary checks remain green.

---

## 1. Root-Cause Findings & TDD Implementation Plan (F1–F7)

### F1 · Attendance status at clock-in
- **Reported Issue:** The tester could record a `12:30 PM` arrival as either `Present` or `Late` for the same shift.
- **Confirmed Root Cause:**
  - `src/pages/crew/CrewAttendancePanels.jsx` (`openOverride` L383–395, Dialog L1028–1055) renders three independent manual status buttons (`present`, `late`, `absent`) disconnected from `timeIn` vs branch `shift_start` (`08:00` + 5 min grace, Manila TZ).
  - `src/queue/attendanceApi.js` (`adminOverrideAttendance` L295–330) persists whichever `status` string was passed without checking `checkedInAt` against `shift_start`.
- **TDD Plan:**
  - **Pure seam (`src/lib/attendanceGeo.js`):** Add `resolveOverrideAttendanceStatus({ mode, timeIn, shiftStart, graceMinutes = 5 })`:
    - When `mode === 'absent'`, returns `'absent'`.
    - When clocked in (`mode !== 'absent'`), deterministically derives `'late'` if `timeIn` exceeds `shiftStart + graceMinutes` (Manila), else `'present'`. Same arrival time on the same shift can NEVER be saved as both `present` and `late`.
  - **UI (`src/pages/crew/CrewAttendancePanels.jsx`):** Replace conflicting `Present / Late / Absent` manual toggle with a clean **Clocked in** vs **Absent** toggle + live auto-derived status badge (`Present (on time)` vs `Late (after 8:05 AM)`) computed from `Time in` vs branch `shift_start`.
  - **API guard (`src/queue/attendanceApi.js`):** Enforce `resolveOverrideAttendanceStatus` inside `adminOverrideAttendance()` when `shiftStart` + `checkedInAt` are supplied.
- **Verification:**
  - [ ] Failing unit test written first → fails → passes (`tests/qaMinimalFixes.test.js`)
  - [ ] Live UI & DB check: `12:30` arrival on `08:00` shift always records `late`; `08:00` / `08:04` always records `present`; `absent` clears clock times.

---

### F2 · Scheduled end and overtime
- **Reported Issue:** The override asks for `Time out` at clock-in; in the screenshot both fields show `12:30 PM`. The requested default shift end is `8:00 PM` Manila (`20:00`), with a later finish when work continues.
- **Confirmed Root Cause:**
  - Live `public.branches` rows all have `shift_end = '18:00:00'` (6:00 PM), and `CrewSettingsPanel` (`src/pages/crew/CrewAttendancePanels.jsx:1091, 1107`) defaults `shift_end` to `'18:00'`.
  - `src/queue/attendanceApi.js:318` had `checked_out_at: hasOut ? checkedOutAt || null : present ? null : new Date().toISOString()`, which stamped `now()` into `checked_out_at` when marking `absent`; reopening that cell pre-filled `Time out` with the same timestamp (`12:30 PM`) as `Time in`!
  - Override dialog (`CrewAttendancePanels.jsx:1056–1065`) always rendered `Time out` at clock-in even when no clock-out existed yet.
- **TDD Plan:**
  - **Constants & pure helpers (`src/lib/attendanceGeo.js`):**
    - Export `DEFAULT_SHIFT_START = '08:00'` and `DEFAULT_SHIFT_END = '20:00'` (8:00 PM Manila).
    - Export `computeOvertimeMinutes(timeOutHhmm, shiftEndHhmm = DEFAULT_SHIFT_END)` returning `0` at/before `20:00` and positive overtime minutes when finishing later (e.g. `21:15` → `75` min).
    - Export `resolveOverrideClockPayload({ mode, date, timeIn, timeOut, recordTimeOut, shiftStart, shiftEnd })`: clears both `checked_in_at` and `checked_out_at` on `absent`; omits/nulls `checked_out_at` during clock-in unless `recordTimeOut` is explicitly enabled and `timeOut` is set (and rejects `timeOut` earlier than `timeIn`).
  - **UI (`src/pages/crew/CrewAttendancePanels.jsx`):**
    - Default `CrewSettingsPanel` `shift_end` to `'20:00'` (8:00 PM Manila).
    - In Override dialog: hide `Time out` at clock-in by default (show a helpful schedule note `Scheduled shift end: 8:00 PM Manila · later time out counts as overtime` and a checkbox/toggle `"Record time out / overtime"` which auto-opens only if the record already has a `checked_out_at`). When `timeOut > shiftEnd`, display an overtime pill (e.g. `Overtime +1h 15m`).
  - **API (`src/queue/attendanceApi.js`):** Never stamp `new Date().toISOString()` into `checked_out_at` when status is `absent` (use `null`).
  - **Forward DB Migration (`supabase/migrations/20261206100000_qa_minimal_fixes.sql`):**
    - `ALTER TABLE public.branches ALTER COLUMN shift_end SET DEFAULT '20:00:00'::time;`
    - Update branches currently on the old `'18:00:00'` default to `'20:00:00'`.
- **Verification:**
  - [ ] Failing unit test written first → fails → passes (`tests/qaMinimalFixes.test.js`)
  - [ ] Guarded forward DB migration applied; `public.branches.shift_end` verified `'20:00:00'`
  - [ ] Live UI check: clock-in override shows `Time in` only (no pre-filled `12:30 PM` in `Time out`); toggling time-out supports `20:00` scheduled end and `> 20:00` overtime cleanly.

---

### F3 · Remove Year from Team Leader intake
- **Reported Issue:** `Team Leader → New Car` asks for the vehicle year. The tester wants that field removed from Team Leader queue intake.
- **Confirmed Root Cause:**
  - `src/pages/OperationsPages.jsx:1988` renders `<FormField label="Year" value={form.vehicle_year} ... />` unconditionally for all roles, and `L2033` displays `form.vehicle_year` in the Review step.
- **TDD Plan:**
  - **Pure helper (`src/queue/queueLogic.js`):** Add `showVehicleYearInQueueIntake(profile)` returning `false` for `ROLES.TEAM_LEAD` (`profile?.role === 'team_lead'`), preserving `true` for other roles where needed (or keeping `vehicle_year` optional in payload/DB).
  - **UI (`src/pages/OperationsPages.jsx`):** Conditionally render the `Year` `<FormField>` only when `showVehicleYearInQueueIntake(profile)` is `true`, and omit `form.vehicle_year` from Step 3 review vehicle summary when hidden. When hidden, never block submission on missing `vehicle_year`.
- **Verification:**
  - [ ] Failing unit test written first → fails → passes (`tests/qaMinimalFixes.test.js`)
  - [ ] Live Playwright check as `team_lead`: `New Car` intake has NO `Year` field and creates a waiting ticket cleanly.

---

### F4 · Guide the Team Leader through an existing queue ticket
- **Reported Issue:** Opening waiting ticket `Q-001` for `TES101` shows ticket details, notes, and status actions together in a long dialog. The tester requests a step-by-step ticket wizard.
- **Confirmed Root Cause:**
  - `src/components/QueueTicketEditor.jsx:502–991` renders Identity, Admin Override, Assign crew, Status actions, Ticket details + CustomerNotesPanel + Car size, Services on this visit, Voucher code, and Adjust price stacked together in one long modal when `variant="modal"`.
- **TDD Plan:**
  - **Pure helper (`src/queue/queueLogic.js`):** Add `getQueueTicketWizardSteps({ status, showEditActions, finished })` returning a clean 3-step sequence for modal ticket walkthroughs:
    1. `details` — **1 · Ticket & Crew** (Ticket details, Car size, Services on visit, and Assign crew when active)
    2. `notes` — **2 · Notes & Voucher** (`CustomerNotesPanel` + internal notes + optional Voucher code)
    3. `actions` — **3 · Status & Actions** (Start Service / Final Checking / Send to Payment / Mark Redo / Cancel + Admin Override if eligible + Adjust price if permitted)
  - Also add `shouldUseQueueTicketWizard({ variant, profile, finished })` (returns `true` when `variant === 'modal'` and not finished — giving Team Lead and floor modal users a clean step-by-step wizard while keeping the full ticket page `variant === 'page'` accessible via "Open full ticket page").
  - **UI (`src/components/QueueTicketEditor.jsx`):** Render compact clickable step indicator (`<ol className="ntw-steps" aria-label="Ticket wizard steps">` with `aria-current="step"`), render only the active step's panels (eliminating the long scroll wall!), and provide clear `Back` / `Next` footer buttons so the Team Leader moves naturally through `Details & Crew` → `Notes` → `Actions` (or taps any step pill directly).
- **Verification:**
  - [ ] Failing unit test written first → fails → passes (`tests/qaMinimalFixes.test.js`)
  - [ ] Live Playwright check as `team_lead`: opening an existing ticket modal renders step-by-step wizard (`1 · Details & Crew`, `2 · Notes`, `3 · Actions`) with `Next`/`Back` navigation and zero broken actions.

---

### F5 · POS voucher code does not apply (Acceptance Check `4.3`)
- **Reported Issue:** Regular discount worked, but the voucher code did not. Must fix voucher application on an eligible order and reconcile the receipt while **preserving the working regular POS discount**.
- **Confirmed Root Causes:**
  1. `src/pages/PosPage.jsx:2212–2224` renders a plain `<Input>` for `Voucher code` with **no Apply button** and **no pre-charge preview/feedback** — `Total Due` never updates before Charge, and cash tender validation blocks Charge if cashier enters the post-voucher cash amount!
  2. `src/pages/PosPage.jsx:1468–1473` rejects all walk-in POS orders (`if (!handoff?.booking_id) toast.error('Put the voucher on a queue ticket. This sale has no ticket.')`).
  3. `src/pages/PosPage.jsx:1494 & 1552–1559` computes `discountMinor` using the **stale** `cartBreakdown` from before `apply_booking_promo_voucher` ran (`cartBreakdown.promoMinor === 0`) AND overwrites `list_price_minor: next` — so `sales.discount_minor` was recorded as `0` and `sales.subtotal_minor` failed to reconcile (`subtotal_minor = total_minor + discount_minor`)!
  4. On multi-service visit groups, `apply_booking_promo_voucher` only checked the single `p_booking_id` service, ignoring sibling services if the eligible service was a sibling line.
- **TDD Plan:**
  - **Forward DB Migration (`supabase/migrations/20261206100000_qa_minimal_fixes.sql`):**
    - Add `SECURITY DEFINER` RPC `public.preview_pos_promo_voucher(p_code text, p_service_ids uuid[], p_subtotal_minor integer, p_customer_id uuid DEFAULT NULL)` (auth-checked for `admin`, `BossMich`, `assistant_super_admin`, `team_lead`, `operations_lead`) that validates active voucher, date window (Manila), remaining uses (`uses_count + active booking holds < max_uses`), `max_per_customer`, `applies_to` (`any`/`wash`/`detailing`/`service`), and returns `{ ok, voucher_id, code, title, discount_kind, discount_percent, discount_amount_minor, discount_minor, final_price_minor }`.
    - Add `SECURITY DEFINER` RPC `public.consume_pos_sale_promo_voucher(p_code text, p_sale_id uuid, p_customer_id uuid DEFAULT NULL, p_discount_minor integer DEFAULT 0)` (auth-checked for POS roles `BossMich`, `assistant_super_admin`, `admin`, idempotent per `(voucher_id, sale_id)`) that atomically increments `promo_vouchers.uses_count` and records a `promo_voucher_redemptions` row with `sale_id` & `consumed_at` for walk-in POS orders!
    - Also allow `promo_voucher_redemptions.booking_id` to be nullable (if currently `NOT NULL` — verify column constraint first!) so walk-in POS voucher redemptions are audited in the exact same ledger!
  - **Pure helpers (`src/lib/posSale.js`):**
    - Add `applyPosPromoVoucherToCart(cart, voucherResult)` for walk-in POS carts: distributes `voucherResult.discount_minor` cleanly across eligible service lines, stores `promo_voucher_code`, `promo_voucher_id`, `promo_discount_minor` on lines while keeping `list_price_minor` intact and lowering `unit_price_minor`, AND ensure `summarizePosBreakdown()` handles BOTH handoff AND walk-in `promo_discount_minor` without double-counting!
    - Add `clearPosPromoVoucherFromCart(cart)` to remove a previewed walk-in voucher cleanly.
    - Keep `applyAdHocDiscount()` **100% untouched** (preserve working regular discount!).
  - **UI (`src/pages/PosPage.jsx`):**
    - Add an explicit **Apply** button (and **Clear/Remove** pill once applied) beside the `Voucher code` input.
    - Pressing Apply:
      - On a queue handoff ticket: calls `apply_booking_promo_voucher`, updates `cart` (preserving original `list_price_minor` or accurate `promo_discount_minor` so `Subtotal − Promo voucher savings = Total Due`) AND updates `activeHandoff`, immediately recalculating `Total Due` and showing a green applied voucher banner!
      - On a walk-in POS order: calls `preview_pos_promo_voucher`, applies discount to eligible cart lines via `applyPosPromoVoucherToCart`, immediately updating `Subtotal`, `Promo voucher savings`, and `Total Due`!
    - Inside `completeSale()`:
      - If user typed a code without clicking Apply yet, run the exact same apply path first.
      - Always recompute `finalBreakdown = summarizePosBreakdown(saleCart, { booking: effectiveBooking })` right before `buildPosSalePayload()` so `discount_minor` and `discount_reason` ALWAYS match the charged cart (`subtotal_minor = total_minor + discount_minor`).
      - After sale completes: consume booking voucher via `consume_booking_promo_voucher` (handoff) OR walk-in voucher via `consume_pos_sale_promo_voucher` (walk-in).
- **Verification:**
  - [ ] Failing unit tests written first → fail → pass (`tests/qaMinimalFixes.test.js`) covering both handoff & walk-in vouchers AND preserving `applyAdHocDiscount`
  - [ ] Live DB rolled-back SQL test for `preview_pos_promo_voucher`, `apply_booking_promo_voucher`, `consume_pos_sale_promo_voucher`, and `complete_pos_sale` reconciliation (`subtotal_minor = total_minor + discount_minor`)
  - [ ] Live POS test with real voucher (`VKWT5E` 10% any, `VK24YK` 10% detailing) + regular ad-hoc discount preservation.

---

### F6 · Repeated selection of Ceramic Coating (Acceptance Check `6.1`)
- **Reported Issue:** Tester could select Ceramic Coating multiple times. Requested behavior: **one selection per detailing service on the same job**, yielding one saved line and charge.
- **Confirmed Root Causes:**
  1. `src/pages/PosPage.jsx:1000–1006` (`addToCart`) increments `quantity` (`line.quantity + 1`) when clicking an already-added detailing tile (e.g., `Ultimate Ceramic Coating`) AND allows adding the same detailing service again under a different size key (`service-<id>-small` + `service-<id>-medium`)!
  2. `src/pages/PosPage.jsx:1755–1765` + `src/lib/posSale.js:232–255` (`canChangePosCartLineQuantity` / `setPosCartLineQuantity`) allows incrementing detailing service quantity via the `+` button up to 99!
  3. Live DB `guard_duplicate_detailing_booking()` (`step 18058` L84) excluded same `visit_group_id` (`and (new.visit_group_id is null or b.visit_group_id is distinct from new.visit_group_id)`), and `assert_pos_sale_integrity` did not reject duplicate detailing `service_id` or detailing `quantity > 1`.
- **TDD Plan:**
  - **Pure helpers (`src/lib/posSale.js`):**
    - Add `isDetailingPosLine(line)` (returns `true` for `catalog_kind === 'detailing'`, `serviceKindFromPayCategory(line.pay_category) === 'detailing'`, or detailing/ceramic/ppf/tint slugs).
    - Add `addLineToPosCart(cart, pricedLine)` returning `{ ok, cart, reason }`: for detailing services, if the same detailing `id` (service ID) is ALREADY in the cart (regardless of size variant), reject duplicate addition with a clear message (`"<Name> is already selected on this job (only one per detailing service)."`), and never increment quantity above `1`.
    - Update `canChangePosCartLineQuantity(line)` / `setPosCartLineQuantity()` so detailing lines stay locked at `quantity = 1` (while `canRemovePosCartLine` still allows removing a walk-in detailing line with Trash!).
    - Update `validatePosSaleCart()` to reject carts with duplicate detailing `service_id` or detailing `quantity > 1`.
  - **UI (`src/pages/PosPage.jsx`):**
    - Route `addToCart()` through `addLineToPosCart()`. Show a clear `toast.info` if already selected, mark already-selected detailing catalog tiles clearly (`Selected`), and show Remove (Trash) without `+` increment on detailing lines in `renderOrderLine()`.
  - **Forward DB Migration (`supabase/migrations/20261206100000_qa_minimal_fixes.sql`):**
    - Tighten `guard_duplicate_detailing_booking()` to block duplicate detailing `service_id` on the same plate/branch/day EVEN within the same `visit_group_id` (excluding only `b.id = new.id` for updates).
    - Update `assert_pos_sale_integrity(payload)` to also reject any detailing service line with `quantity > 1` or duplicate detailing `service_id` in the same sale payload.
- **Verification:**
  - [ ] Failing unit tests written first → fail → pass (`tests/qaMinimalFixes.test.js`)
  - [ ] Live DB rolled-back SQL verification of `guard_duplicate_detailing_booking` & `assert_pos_sale_integrity`
  - [ ] Live Playwright check in POS & Bookings: clicking Ceramic Coating repeatedly only keeps 1 line at qty 1 and 1 charge.

---

### F7 · Returned POS order gets stuck in Queue (Acceptance Check `4.5`)
- **Reported Issue:** After returning an unpaid job from POS, the tester could not assign a new crew. Resending required going through `In Progress` again, and `Start Service` did not work with any crew the tester tried. Preserve the working POS-to-Queue return and verify one sale at the corrected amount.
- **Confirmed Root Causes:**
  1. Live DB `public.sync_queue_assignments()` rejects crew changes whenever `target_booking.status` is NOT in `('waiting', 'in_progress')`:
     - Returning an unpaid job from POS sets status to `final_checking` (after `send_queue_ticket_to_payment` had released all active crew).
     - Attempting to assign new crew in `final_checking` OR `redo` throws `'Assignments can only change while a booking is waiting or in progress'`!
  2. Deadlock in `final_checking` → `in_progress` and `redo` → `Start Service`:
     - `admin_override_queue_status` requires active present crew (`visit_has_present_crew`) before moving to `in_progress`, while `sync_queue_assignments` refused to let anyone assign crew in `final_checking` or `redo`!
     - `QueueTicketEditor.jsx:423` (`runStart`) called `assignStaff(ticket, freeSelectedCrew)` while `ticket.status === 'redo'` → hit `sync_queue_assignments` error for EVERY crew member the tester tried!
  3. In `QueueTicketEditor.jsx`, when a returned ticket is in `final_checking`, the `Assign crew` section was collapsed and unclear, and there was no clean hint that the Team Lead can either (a) update crew/service/price and click **`Send to Payment`** directly from `final_checking` (NO need to go through `In Progress` again!), OR (b) click **`Mark Redo`** / **`Start Service`** if physical rework is needed.
- **TDD Plan:**
  - **Forward DB Migration (`supabase/migrations/20261206100000_qa_minimal_fixes.sql`):**
    - Update `public.sync_queue_assignments(input_booking_id uuid, input_staff_ids uuid[])` to allow assignment changes in `('waiting', 'in_progress', 'final_checking', 'redo')` (preserving all role, ASA grant, branch access, active staff, and today-timed-in present/late checks!).
    - Keep `started_at = case when target_booking.status::text = 'in_progress' then mutation_time else null end` so assigning crew in `final_checking` or `redo` records active assignments without corrupting timestamps, and `send_queue_ticket_to_payment` continues releasing active assignments upon resend!
  - **Pure logic (`src/queue/queueLogic.js`):**
    - Export `canAssignCrewAtStatus(status)` returning `['waiting', 'in_progress', 'final_checking', 'redo'].includes(status)`.
    - Export `canResendReturnedTicketDirectly(status, { canManageQueue, canPushToPayment })` verifying `final_checking` can be resent directly to POS without re-entering `in_progress`.
  - **Client (`src/queue/queueApi.js` & `src/components/QueueTicketEditor.jsx`):**
    - Keep `assignStaff()` auto-promoting ONLY when `ticket.status === 'waiting'` (so assigning/reassigning crew in `final_checking` keeps it in `final_checking` ready to resend straight to POS, and in `redo` lets `Start Service` immediately transition to `in_progress`!).
    - In `QueueTicketEditor.jsx`: allow saving crew in `final_checking` and `redo`; show clear guidance on returned `final_checking` tickets that TL can reassign crew, adjust/change service, and click **Send to Payment** directly (or **Mark Redo** → **Start Service** if rework is needed).
    - Verify `send_queue_ticket_to_payment` + `complete_pos_sale` produce **exactly one pending handoff** and **exactly one paid sale** at the corrected amount after return → edit/reassign → resend → charge.
- **Verification:**
  - [ ] Failing unit tests written first → fail → pass (`tests/qaMinimalFixes.test.js`)
  - [ ] Live DB rolled-back SQL test covering full lifecycle: `waiting` → assign crew A → `in_progress` → `final_checking` → `send_queue_ticket_to_payment` → POS `Return to Queue` (`admin_override_queue_status` to `final_checking`) → reassign crew B (`sync_queue_assignments` succeeds!) → Option A direct `send_queue_ticket_to_payment` at corrected amount → `complete_pos_sale` (1 sale, 1 handoff) AND Option B `Mark Redo` → reassign crew B → `Start Service` (`in_progress`) → `final_checking` → `send_queue_ticket_to_payment`!
  - [ ] Live Playwright E2E check preserving working POS-to-Queue return.

---

## 2. Open Acceptance Checks Verification Matrix (All 16 Checks)

Each check from `Hakum_QA_Minimal.pdf` Section `03 Still needs work` will be executed and verified with real evidence (code, DB, automated tests, and live deployed verification):

| Check | Requirement | Planned Verification Method | Status | Evidence |
|---|---|---|---|---|
| **1.2** | Verify collapsed and mobile menus | `npm run e2e:sidebar-820` + live deployed desktop collapsed (1280px) & mobile (390px) menu walk | [ ] | Pending |
| **2.2** | Verify average Waiting Time | Verify `averageWaitingMinutes` unit tests + live `TeamLeadQueuePage` KPI & DB wait-time calculation | [ ] | Pending |
| **2.6** | Verify change one service | Verify `QueueTicketEditor` `Change service` on multi-service visit updates only selected line + DB check | [ ] | Pending |
| **2.7** | Verify status and available actions | Verify `getQueueTicketActionFlags` matrix across roles (`team_lead`, `admin`, `BossMich`, `operations_lead`) + live UI | [ ] | Pending |
| **4.3** | Fix voucher application on eligible order & reconcile receipt; preserve working regular discount *(F5)* | TDD unit tests + live DB SQL reconciliation (`subtotal_minor = total_minor + discount_minor`) + live POS test (voucher + regular discount) | [ ] | Pending |
| **4.5** | Resolve crew reassignment & blocked resend after unpaid POS return; 1 sale at corrected amount; preserve POS-to-Queue return *(F7)* | TDD unit tests + live DB full return/reassign/redo/start/resend/charge test + live UI E2E | [ ] | Pending |
| **4.6** | Verify four-order reconciliation | Verify 4 distinct POS orders (cash, GCash, split, discounted/voucher) reconcile across `sales`, `sale_line_items`, `daily_sales_summary`, and POS daily close | [ ] | Pending |
| **5.1** | Verify saving, reloading and role/branch visibility *(PDF ticked but wrote "unchecked")* | Live DB RLS + Playwright check: save customer note, reload page, verify persistence + role/branch visibility across `team_lead`, `admin`, `BossMich` | [ ] | Pending |
| **6.1** | Prevent repeated selection of Ceramic Coating on one job; verify 1 saved line and charge *(F6)* | TDD unit tests + live DB trigger/RPC guard + live POS/Booking check | [ ] | Pending |
| **6.2** | Verify Polish price and routing | Verify DB `services` row (`Polish`, `slug='polish'`, `pay_category='general'`, `small=₱2,500 / medium=₱3,000 / large=₱3,500 / xl=₱4,500`) routes to wash/bay queue (not multi-day detailing) & prices accurately by size | [ ] | Pending |
| **7.1** | Verify changed-file review | Full `git diff` + `/find-bugs` security/logic/race review across every changed file | [ ] | Pending |
| **7.2** | Verify form, API and database results | End-to-end form → API/RPC → DB row verification across F1–F7 + `5.1` | [ ] | Pending |
| **7.4** | Verify cross-module reconciliation | Verify Queue ↔ POS ↔ Sales ↔ Finance (`daily_sales_summary`) ↔ Attendance ↔ Bookings totals match | [ ] | Pending |
| **7.6** | Verify automated checks | `npm run lint`, `npm run audit:api-auth`, `npm test`, `npm run build`, `npm run test:browser`, `npm run check`, `npm run archify:audit` | [ ] | Pending |
| **7.7** | Verify evidence review | All test outputs, SQL proofs, Vercel deployment SHA, and live E2E outputs recorded here | [ ] | Pending |
| **7.8** | Verify handover and retest | Clean `git push origin main`, live Vercel production retest (`https://www.hakumautocare.com`), `graphify update .`, `archify:audit`, clean working tree | [ ] | Pending |

---

## 3. Execution Order & Gate Checks

1. [x] Root-cause investigation complete across source files, Graphify graph, and live Supabase DB.
2. [x] Full Markdown plan checklist written (`docs/QA_MINIMAL_PLAN_CHECKLIST.md`).
3. [ ] **TDD Batch 1 (F1 & F2):** Write failing unit tests → implement `attendanceGeo.js`, `attendanceApi.js`, `CrewAttendancePanels.jsx` → verify green + regression check.
4. [ ] **TDD Batch 2 (F3 & F4):** Write failing unit tests → implement `queueLogic.js`, `OperationsPages.jsx`, `QueueTicketEditor.jsx` → verify green + regression check.
5. [ ] **TDD Batch 3 (F5, F6, F7):** Write failing unit tests → implement `posSale.js`, `PosPage.jsx`, `queueLogic.js`, `queueApi.js`, `QueueTicketEditor.jsx` → verify green + regression check.
6. [ ] **DB Migration & Live DB Verification:** Author guarded forward migration `supabase/migrations/20261206100000_qa_minimal_fixes.sql`, apply cleanly to Supabase `lybxhpzzqqyqswvuwpxv` + register in `schema_migrations`, run rolled-back live SQL tests for F2, F5, F6, F7, `4.6`, `5.1`, `6.2`.
7. [ ] **Full Automated Local Verification + `/find-bugs` + Graphify + Archify:**
   - `npm run lint`
   - `npm run audit:api-auth`
   - `npm test`
   - `npm run build`
   - `npm run test:browser`
   - `npm run check`
   - `/find-bugs` diff audit
   - `graphify update .`
   - `npm run archify:audit`
8. [ ] **Push & Live Production Verification:**
   - Commit & `git push origin main`
   - Confirm Vercel deployment is `READY` at new commit SHA + check runtime errors
   - Run live production Playwright E2E checks across F1–F7 and open checks `1.2`–`7.8` (with full QA data cleanup)
   - Update this checklist with exact evidence, commit & push final doc update cleanly.
