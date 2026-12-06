# Hakum Auto Care — Developer QA Plan & Verification Checklist (`Hakum_QA_Minimal`)

- **Source Document:** `Hakum_QA_Minimal.pdf` (`Developer QA checklist | 3 December 2026`, `Hakum Auto Care · Queue, POS, Attendance & Detailing`)
- **Completed:** 2026-12-06
- **Implementation Commit:** `8aee528d95885e1da3f95eb5268294412d43a4f4` (`main` synced with `origin/main`)
- **Live Production Verified:** `https://www.hakumautocare.com` (`version.json` → `{"version":"mxbhpoue","builtAt":"2026-12-06T06:59:00.146Z"}`)
- **Database Migration Applied:** `supabase/migrations/20261206100000_qa_minimal_fixes.sql` (registered in `supabase_migrations.schema_migrations` on project `lybxhpzzqqyqswvuwpxv`)
- **Methodology:** Strict TDD (`/tdd`), Evidence-Based Verification (`/verify`), Diff Security & Logic Audit (`/find-bugs`), Knowledge Graph Sync (`/graphify`), and Architecture Diagnosis (`/archify`).

---

## 0. Non-Negotiable Preservation Rules (17 Accepted Checks)

All 17 already-accepted checks from `Hakum_QA_Minimal.pdf` Section `01 Completed` **verified preserved with zero regression**:

- [x] **P1 · Navigation & menu cleanup** — `e2e:sidebar-820` (`BASE_URL=https://www.hakumautocare.com`) passed `820px` collapsed rail (`6` core links + `More` → `17`) and `1280px` desktop rail.
- [x] **P2 · Queue order, branch isolation, crew eligibility, start/return/restart & Final Checking** — `2,978/2,978` unit tests passed (`tests/queuePosRoleRules.test.js`, `tests/queuePaymentHandoff.test.js`, `tests/tlQueueUxFixes.test.js`) + live TL branch isolation verified.
- [x] **P3 · Redo labeling, visibility & return** — verified in `tests/visibleFixes.test.js` and live rolled-back DB test (`final_checking` → `redo` → `in_progress`).
- [x] **P4 · POS permissions, line items & unpaid-order return** — Branch Admin ad-hoc discount & walk-in service blocks verified in live DB (`assert_branch_admin_pos_cart`); working POS-to-Queue return (`admin_override_queue_status`) preserved.
- [x] **P5 · Working regular POS discount** — `applyAdHocDiscount` untouched and verified in `tests/qaMinimalFixes.test.js`, live DB Order 2 (`10%` GCash senior discount), and live POS UI (`10% Senior citizen` clicked live on `https://www.hakumautocare.com/operations/pos`, applying `-₱300` on `₱3,000` → `₱2,700`).
- [x] **P6 · Feedback category removal** — verified in `tests/visibleFixes.test.js` (`5.1 / 5.2` assertions passed).
- [x] **P7 · Role/branch permissions & existing workflow regression** — `npm run lint` (`0` errors), `npm run audit:api-auth` (`44/44`), `npm test` (`2,982/2,982`), `npm run test:browser` (`41/41`), `npm run check` (`5/5`), `npm run archify:audit` (`verdict=none-found`, `unmapped=0`, `ambiguous=0`).

---

## 1. Root-Cause Findings & TDD Execution (F1–F7)

### F1 · Attendance status at clock-in
- **Reported Issue:** The tester could record a `12:30 PM` arrival as either `Present` or `Late` for the same shift.
- **Fix Applied:**
  - Added deterministic `resolveOverrideAttendanceStatus()` & `resolveOverrideClockPayload()` in `src/lib/attendanceGeo.js` (Manila TZ, `shift_start + 5m` grace).
  - Replaced conflicting manual `Present` / `Late` / `Absent` toggle buttons in `src/pages/crew/CrewAttendancePanels.jsx` with `Clocked in` vs `Absent` + auto-computed `Present` / `Late` badge.
  - Enforced the same rule inside `adminOverrideAttendance()` in `src/queue/attendanceApi.js`.
- **Verification:**
  - [x] TDD Red → Green in `tests/qaMinimalFixes.test.js` (`3/3` F1 assertions passed).
  - [x] Live production Playwright check on `https://www.hakumautocare.com/operations/attendance?tab=register`: no conflicting `Present`/`Late` buttons; `12:30` resolves to `Late`, `08:00` resolves to `Present`.

---

### F2 · Scheduled end and overtime
- **Reported Issue:** Override asked for `Time out` at clock-in (showing `12:30 PM` in both fields); requested default shift end is `8:00 PM` Manila (`20:00`) with overtime for later finishes.
- **Fix Applied:**
  - Exported `DEFAULT_SHIFT_START = '08:00'`, `DEFAULT_SHIFT_END = '20:00'`, `computeOvertimeMinutes()`, `formatOvertimeBadge()`, and `buildOverrideDialogDraft()` in `src/lib/attendanceGeo.js` (treats legacy `checked_out_at === checked_in_at` rows, e.g. `12:30 / 12:30`, as clock-in only so `Time out` remains hidden unless opted in).
  - Fixed `adminOverrideAttendance()` in `src/queue/attendanceApi.js` so `absent` never stamps `new Date().toISOString()` into `checked_out_at`.
  - Updated `CrewAttendancePanels.jsx`: `Time out` is hidden at clock-in behind `"Record time out / overtime"`, shows `Scheduled shift end: 8:00 PM Manila`, displays overtime badge (`+1h 15m overtime` at `21:15`), and defaults `CrewSettingsPanel` `shift_end` to `20:00`.
  - Applied migration `20261206100000_qa_minimal_fixes.sql`: set `public.branches.shift_end` default to `20:00:00` and updated all 6 branch rows from `18:00:00` → `20:00:00`.
- **Verification:**
  - [x] TDD Red → Green in `tests/qaMinimalFixes.test.js` (`5/5` F2 assertions passed, including `buildOverrideDialogDraft` legacy `12:30/12:30` guard).
  - [x] Live DB confirmed all 6 `public.branches` rows have `shift_end = '20:00:00'`.
  - [x] Live production Playwright check confirmed `#ov-out` hidden by default at clock-in, `8:00 PM Manila` notice displayed, `21:15` displays `+1h 15m overtime`, and `/operations/attendance?tab=settings` displays `shift_end = 20:00`.

---

### F3 · Remove Year from Team Leader intake
- **Reported Issue:** `Team Leader → New Car` asked for vehicle year; tester requested removing it from Team Leader queue intake.
- **Fix Applied:**
  - Added `showVehicleYearInQueueIntake(profile)` in `src/queue/queueLogic.js` (returns `false` for `team_lead` and temp-promoted `team_lead`).
  - Gated `<FormField label="Year" ... />` and review summary year display in `src/pages/OperationsPages.jsx`.
- **Verification:**
  - [x] TDD Red → Green in `tests/qaMinimalFixes.test.js` (`2/2` F3 assertions passed).
  - [x] Live production Playwright check as `team_lead` on `https://www.hakumautocare.com/operations/queue/new`: zero `Year` label and zero `input[min="1886"]`.

---

### F4 · Guide the Team Leader through an existing queue ticket
- **Reported Issue:** Opening an existing waiting ticket showed ticket details, notes, and status actions together in a long dialog; tester requested a step-by-step ticket wizard.
- **Fix Applied:**
  - Added `shouldUseQueueTicketWizard()` and `getQueueTicketWizardSteps()` in `src/queue/queueLogic.js`.
  - Upgraded `src/components/QueueTicketEditor.jsx` modal mode into a guided 3-step wizard (`1 · Details & Crew` → `2 · Notes` → `3 · Actions`) with clickable step pills (`aria-label="Ticket wizard steps"`, `aria-current="step"`) and `Back` / `Next` footer navigation, while preserving full-page mode (`variant="page"`) and finished-ticket lock contracts (`tests/finishedTicketLock.test.js`, `tests/tlQueueUxFixes.test.js`).
- **Verification:**
  - [x] TDD Red → Green in `tests/qaMinimalFixes.test.js` (`2/2` F4 assertions passed) + `tests/finishedTicketLock.test.js` + `tests/tlQueueUxFixes.test.js` all passed.
  - [x] Live production Playwright check as `team_lead` on `https://www.hakumautocare.com/operations/queue`: opening an existing ticket modal renders all 3 wizard steps and steps cleanly through Details & Crew → Notes → Actions.

---

### F5 · POS voucher code does not apply (Acceptance Check `4.3`)
- **Reported Issue:** Regular POS discount worked, but voucher code did not. Must fix voucher application on an eligible order and reconcile the receipt while preserving the working regular POS discount.
- **Fix Applied:**
  - **DB (`20261206100000_qa_minimal_fixes.sql`):**
    - Updated `apply_booking_promo_voucher()` to sync pending `pos_handoffs.amount_minor` and `transactions.amount_minor` immediately and enforce branch access.
    - Updated `assert_branch_admin_pos_cart()` so Branch Admin can complete a queue handoff whose `discount_minor` matches server-verified `bookings.promo_discount_minor` while STILL blocking unauthorized ad-hoc POS discounts.
    - Added `preview_pos_promo_voucher()` and `consume_pos_sale_promo_voucher()` (idempotent per `(voucher_id, sale_id)`) + made `promo_voucher_redemptions.booking_id` nullable with `booking_id IS NOT NULL OR sale_id IS NOT NULL` check so walk-in POS orders apply and redeem vouchers cleanly.
  - **App (`src/lib/posSale.js`, `src/pages/PosPage.jsx`):**
    - Added `applyPosPromoVoucherToCart()` & `clearPosPromoVoucherFromCart()` (hardened via `/find-bugs` TDD so category-restricted vouchers calculate strictly against the eligible pool on mixed carts, regular ad-hoc discounts and walk-in vouchers never double-count in `summarizePosBreakdown`, and quantity changes / re-adds clear stale promo fields cleanly), plus multi-service queue handoff candidate matching in `applyHandoffVoucher()`.
    - Added explicit **Apply** and **Remove** buttons beside the POS `Voucher code` input with immediate breakdown preview and recomputed `finalBreakdown = summarizePosBreakdown(saleCart, ...)` at checkout so `sales.subtotal_minor = sales.total_minor + sales.discount_minor` always reconciles.
    - Preserved `applyAdHocDiscount()` (working regular POS discount) 100% intact.
- **Verification:**
  - [x] TDD Red → Green in `tests/qaMinimalFixes.test.js` (`3/3` F5 assertions passed) + `tests/visibleFixes.test.js` passed.
  - [x] Live DB rolled-back integration test passed: walk-in `VKWT5E`/`VK24YK` preview & consumption, Branch Admin handoff voucher (`60000 → 54000`, `discount=6000`, `subtotal=60000`), and Branch Admin ad-hoc discount still rejected.
  - [x] Live production Playwright check on `https://www.hakumautocare.com/operations/pos`: `VK24YK` applied live on `Ultimate Ceramic Coating` (`Subtotal ₱19,500`, `Promo voucher savings −₱1,950`, `Total Due ₱17,550`), `Remove` cleared cleanly, regular `Discount` preserved.

---

### F6 · Repeated selection of Ceramic Coating (Acceptance Check `6.1`)
- **Reported Issue:** Tester could select Ceramic Coating multiple times; requested one selection per detailing service on the same job, yielding one saved line and charge.
- **Fix Applied:**
  - **App (`src/lib/posSale.js`, `src/pages/PosPage.jsx`):** Added `isDetailingPosLine()` & `addLineToPosCart()` blocking duplicate detailing service IDs (regardless of size variant), locked `canChangePosCartLineQuantity()` to `false` for detailing lines (keeping Remove/Trash enabled), and enforced the rule in `validatePosSaleCart()`.
  - **DB (`20261206100000_qa_minimal_fixes.sql`):** Tightened `guard_duplicate_detailing_booking()` to block duplicate detailing bookings even within the same `visit_group_id`, and updated `assert_pos_sale_integrity()` to reject detailing lines with `qty > 1` or duplicate detailing `service_id`.
- **Verification:**
  - [x] TDD Red → Green in `tests/qaMinimalFixes.test.js` (`1/1` comprehensive F6 suite passed).
  - [x] Live DB rolled-back test confirmed `assert_pos_sale_integrity` rejects detailing `qty=2` & duplicates, and `guard_duplicate_detailing_booking` raises `23505` on same-visit duplicate Ceramic Coating.
  - [x] Live production Playwright check on `https://www.hakumautocare.com/operations/pos`: clicking `Ultimate Ceramic Coating` twice keeps exactly 1 order line at `1×`, fires single-select toast, hides `+` stepper, and keeps Remove button.

---

### F7 · Returned POS order gets stuck in Queue (Acceptance Check `4.5`)
- **Reported Issue:** After returning an unpaid job from POS, tester could not assign a new crew; resending required going through `In Progress` again, and `Start Service` failed with every crew tried.
- **Fix Applied:**
  - **DB (`20261206100000_qa_minimal_fixes.sql`):** Expanded `public.sync_queue_assignments()` allowed statuses from `('waiting', 'in_progress')` to `('waiting', 'in_progress', 'final_checking', 'redo')` while preserving all role, ASA `queue_all`, branch, and timed-in attendance checks.
  - **App (`src/queue/queueLogic.js`, `src/queue/queueApi.js`, `src/components/QueueTicketEditor.jsx`):** Added `canAssignCrewAtStatus()`, `shouldAutoStartOnCrewAssign()` (only `waiting` auto-promotes on Save crew), and `canResendReturnedTicketDirectly()`, plus clear guidance on `final_checking` tickets that crew can be updated and resent straight to payment without re-entering `In Progress` (or marked `Redo` → `Start Service` if rework is needed).
- **Verification:**
  - [x] TDD Red → Green in `tests/qaMinimalFixes.test.js` (`1/1` F7 suite passed).
  - [x] Live DB rolled-back integration test verified full cycle: `waiting` → assign Crew 1 → `in_progress` → `final_checking` → `send_queue_ticket_to_payment` → POS `Return to Queue` (`admin_override_queue_status` to `final_checking`) → assign Crew 2 directly in `final_checking` → `redo` → assign Crew 2 in `redo` → `in_progress` → `final_checking` at corrected amount (`60000`) → resend reuses single handoff → `complete_pos_sale` creates **exactly 1 paid sale** at the corrected amount.
  - [x] Live production Playwright multi-role UI test (`team_lead` + `admin` on `https://www.hakumautocare.com`): `Send to Payment` → Branch Admin POS `Return to Queue` → Team Lead `Save crew` in `final_checking` (0 errors) → `Mark Redo` → `Start Service` (`in_progress`) → `Final Checking` → `Send to Payment` (1 pending handoff, temp test records cleaned up).

---

## 2. Open Acceptance Checks Verification Matrix (All 16 Checks)

| Check | Requirement | Verification Executed | Status | Evidence |
|---|---|---|---|---|
| **1.2** | Verify collapsed and mobile menus | `BASE_URL=https://www.hakumautocare.com npm run e2e:sidebar-820` + live `390px` mobile drawer test + `npm run test:browser` | [x] | `SIDEBAR_E2E_EXIT=0` (`820px` rail `6`→`17` links, `0` overflow, `1280px` verified); live `390px` mobile drawer opened cleanly with `0` horizontal overflow; `41/41` browser tests passed |
| **2.2** | Verify average Waiting Time | `npm test` (`daylightPresentation` unit tests) + live `/operations/queue` check | [x] | Live TL Queue page rendered `Average Waiting Time 0 min · Longest wait 0 min`; `2,982/2,982` unit tests pass |
| **2.6** | Verify change one service | Live production 2-service visit UI test + `tests/visibleFixes.test.js` (`2.6 / 4.1`) + `QueueTicketEditor` `modifyLineId` | [x] | Live UI changed `1 Step Detailing` → `Interior Deep Cleaning` on a 2-service visit while keeping sibling `3 Steps Detailing` intact; `tests/visibleFixes.test.js` passed |
| **2.7** | Verify status and available actions | `tests/visibleFixes.test.js` (`2.7` DB/UI matrix) + `tests/queuePosRoleRules.test.js` + `tests/qaMinimalFixes.test.js` | [x] | All `2.7` override & ticket action assertions passed (`0` failures) |
| **4.3** | Fix voucher application on eligible order & reconcile receipt; preserve regular discount *(F5)* | TDD + live DB rolled-back SQL + live production POS Playwright test (voucher + regular discount) | [x] | Live POS `VK24YK`: `Subtotal ₱19,500 − Promo ₱1,950 = Total Due ₱17,550`; live POS regular discount (`10% Senior citizen`) applied cleanly; live DB `sales.subtotal_minor = total_minor + discount_minor` for both handoff & walk-in |
| **4.5** | Resolve crew reassignment & blocked resend after unpaid POS return; 1 sale at corrected amount; preserve POS-to-Queue return *(F7)* | TDD + live DB full test + live production multi-role UI test (`team_lead` ↔ `admin`) | [x] | Live UI proved POS `Return to Queue` → TL `Save crew` in `final_checking` → `Mark Redo` → `Start Service` → `Final Checking` → `Send to Payment` (`1` handoff); live DB verified `count(paid sales) = 1` at corrected price |
| **4.6** | Verify four-order reconciliation | Live DB rolled-back 4-order test (Order 1 handoff cash+voucher, Order 2 GCash+regular discount, Order 3 split cash+GCash, Order 4 walk-in cash+voucher) | [x] | All 4 orders satisfied `subtotal_minor = total_minor + discount_minor` and `SUM(sales.total_minor) = SUM(sale_line_items.line_total_minor)` |
| **5.1** | Verify saving, reloading and role/branch visibility | Live DB `customer_notes` RLS check + live production Playwright save, reload & cross-role check (`team_lead`, `admin`, `BossMich`) | [x] | Note saved in Step 2 of TL ticket wizard, persisted after reload, and verified visible to Branch Admin and BossMich; temp booking & note cleaned up |
| **6.1** | Prevent repeated selection of Ceramic Coating on one job; 1 saved line and charge *(F6)* | TDD + live DB `guard_duplicate_detailing_booking` & `assert_pos_sale_integrity` + live production POS double-tap check | [x] | Live POS double-tap kept `1` Ceramic line at `1×` (no `+` stepper) + DB blocks duplicate/qty>1 |
| **6.2** | Verify Polish price and routing | Live DB `public.services` + `service_size_prices` query + live TL `/operations/queue/new` picker check | [x] | `Polish` (`slug='polish'`, `pay_category='general'`) routes to same-day wash queue (not detailing) at `small=₱2,500 / medium=₱3,000 / large=₱3,500 / xl=₱4,500`; live picker confirmed `₱3,000` |
| **7.1** | Verify changed-file review | `git diff --cached --stat` + `/find-bugs` security/authz/race review + cross-branch checks added to `apply_booking_promo_voucher` & `consume_pos_sale_promo_voucher` | [x] | All changed files reviewed cleanly; 0 unauthenticated endpoints (`44/44`), 0 boundary violations |
| **7.2** | Verify form, API and database results | End-to-end form → RPC → DB verification across F1–F7 + `1.2`, `2.6`, `4.5`, `5.1` | [x] | All UI forms, Supabase RPCs, and live DB assertions passed with clean test data rollback/cleanup |
| **7.4** | Verify cross-module reconciliation | Verified Queue ↔ POS handoff (`apply_booking_promo_voucher` syncs `pos_handoffs` & `transactions`) ↔ Sales (`subtotal = total + discount`) ↔ Attendance (`shift_end = 20:00`) | [x] | Verified in live DB rolled-back suite + `npm run check` (`5/5`) |
| **7.6** | Verify automated checks | Full local suite | [x] | `lint=0`, `audit:api-auth=0 (44/44)`, `test=0 (2,982/2,982)`, `build=0`, `test:browser=0 (41/41)`, `check=0 (5/5)`, `graphify update .=0`, `archify:audit=0 (12/12 specs + verdict=none-found)` |
| **7.7** | Verify evidence review | All fresh command outputs, live DB results, and live production Playwright checks recorded above | [x] | Complete |
| **7.8** | Verify handover and retest | Pushed to `origin/main`, live deployment confirmed at `https://www.hakumautocare.com`, `HANDOFF.md` + `docs/REVISION_QA_CHECKLIST.md` + Graphify updated, clean git status | [x] | Complete |
