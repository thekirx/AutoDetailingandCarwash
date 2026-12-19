import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import {
  DEFAULT_SHIFT_START,
  DEFAULT_SHIFT_END,
  resolveOverrideAttendanceStatus,
  computeOvertimeMinutes,
  resolveOverrideClockPayload,
  formatOvertimeBadge,
  buildOverrideDialogDraft,
} from '../src/lib/attendanceGeo.js'
import {
  showVehicleYearInQueueIntake,
  shouldUseQueueTicketWizard,
  getQueueTicketWizardSteps,
  canAssignCrewAtStatus,
  shouldAutoStartOnCrewAssign,
  canResendReturnedTicketDirectly,
} from '../src/queue/queueLogic.js'
import {
  applyAdHocDiscount,
  applyPosPromoVoucherToCart,
  clearPosPromoVoucherFromCart,
  summarizePosBreakdown,
  displayPosLineListMinor,
  validatePosSaleCart,
  isDetailingPosLine,
  addLineToPosCart,
  canChangePosCartLineQuantity,
  setPosCartLineQuantity,
  canRemovePosCartLine,
} from '../src/lib/posSale.js'

const ROOT = resolve(import.meta.dirname, '..')

// ============================================================================
// F1 · Attendance status at clock-in (no contradictory Present vs Late)
// ============================================================================

test('F1: 12:30 PM arrival on 08:00 shift always resolves to late, never present', () => {
  assert.equal(
    resolveOverrideAttendanceStatus({ mode: 'clocked_in', timeIn: '12:30', shiftStart: '08:00' }),
    'late',
  )
  // Even if caller passes a stale status='present', arrival time governs deterministically
  assert.equal(
    resolveOverrideAttendanceStatus({ mode: 'present', timeIn: '12:30', shiftStart: '08:00' }),
    'late',
  )
})

test('F1: on-time arrival (<= shift_start + 5m grace) always resolves to present, never late', () => {
  assert.equal(
    resolveOverrideAttendanceStatus({ mode: 'clocked_in', timeIn: '08:00', shiftStart: '08:00' }),
    'present',
  )
  assert.equal(
    resolveOverrideAttendanceStatus({ mode: 'late', timeIn: '08:05', shiftStart: '08:00' }),
    'present',
  )
  assert.equal(
    resolveOverrideAttendanceStatus({ mode: 'clocked_in', timeIn: '08:06', shiftStart: '08:00' }),
    'late',
  )
})

test('F1: absent mode always resolves to absent regardless of shift start', () => {
  assert.equal(
    resolveOverrideAttendanceStatus({ mode: 'absent', timeIn: '12:30', shiftStart: '08:00' }),
    'absent',
  )
})

// ============================================================================
// F2 · Scheduled end 8:00 PM Manila + overtime & no Time out prompt at clock-in
// ============================================================================

test('F2: default shift schedule is 08:00 to 20:00 (8:00 PM Manila)', () => {
  assert.equal(DEFAULT_SHIFT_START, '08:00')
  assert.equal(DEFAULT_SHIFT_END, '20:00')
})

test('F2: overtime minutes are 0 at or before 20:00 and positive after 20:00', () => {
  assert.equal(computeOvertimeMinutes('19:45', '20:00'), 0)
  assert.equal(computeOvertimeMinutes('20:00', '20:00'), 0)
  assert.equal(computeOvertimeMinutes('21:15', '20:00'), 75)
  assert.equal(formatOvertimeBadge(75), '+1h 15m overtime')
  assert.equal(formatOvertimeBadge(0), '')
})

test('F2: clock-in override clears checkedOutAt unless recordTimeOut is explicitly enabled', () => {
  const clockInOnly = resolveOverrideClockPayload({
    mode: 'clocked_in',
    date: '2026-12-06',
    timeIn: '12:30',
    timeOut: '12:30',
    recordTimeOut: false,
    shiftStart: '08:00',
    shiftEnd: '20:00',
  })
  assert.equal(clockInOnly.ok, true)
  assert.equal(clockInOnly.status, 'late')
  assert.equal(clockInOnly.checkedInAt, '2026-12-06T04:30:00.000Z')
  assert.equal(clockInOnly.checkedOutAt, null)

  const withOvertime = resolveOverrideClockPayload({
    mode: 'clocked_in',
    date: '2026-12-06',
    timeIn: '08:00',
    timeOut: '21:30',
    recordTimeOut: true,
    shiftStart: '08:00',
    shiftEnd: '20:00',
  })
  assert.equal(withOvertime.ok, true)
  assert.equal(withOvertime.status, 'present')
  assert.equal(withOvertime.checkedOutAt, '2026-12-06T13:30:00.000Z')
  assert.equal(withOvertime.overtimeMinutes, 90)

  const absentPayload = resolveOverrideClockPayload({
    mode: 'absent',
    date: '2026-12-06',
    timeIn: '12:30',
    timeOut: '12:30',
    recordTimeOut: true,
    shiftStart: '08:00',
    shiftEnd: '20:00',
  })
  assert.equal(absentPayload.ok, true)
  assert.equal(absentPayload.status, 'absent')
  assert.equal(absentPayload.checkedInAt, null)
  assert.equal(absentPayload.checkedOutAt, null)

  const invalidOutBeforeIn = resolveOverrideClockPayload({
    mode: 'clocked_in',
    date: '2026-12-06',
    timeIn: '12:30',
    timeOut: '11:00',
    recordTimeOut: true,
    shiftStart: '08:00',
    shiftEnd: '20:00',
  })
  assert.equal(invalidOutBeforeIn.ok, false)
})

test('F2: opening override on legacy row where checked_out_at equals checked_in_at (12:30/12:30) hides Time out', () => {
  const legacySame = buildOverrideDialogDraft(
    {
      status: 'late',
      checked_in_at: '2026-12-06T04:30:00.000Z',
      checked_out_at: '2026-12-06T04:30:00.000Z',
    },
    { nowHhmm: '12:30' },
  )
  assert.equal(legacySame.mode, 'clocked_in')
  assert.equal(legacySame.timeIn, '12:30')
  assert.equal(legacySame.recordTimeOut, false)
  assert.equal(legacySame.timeOut, '')

  const realClockOut = buildOverrideDialogDraft(
    {
      status: 'present',
      checked_in_at: '2026-12-06T00:00:00.000Z',
      checked_out_at: '2026-12-06T13:15:00.000Z',
    },
    { nowHhmm: '21:15' },
  )
  assert.equal(realClockOut.mode, 'clocked_in')
  assert.equal(realClockOut.timeIn, '08:00')
  assert.equal(realClockOut.recordTimeOut, true)
  assert.equal(realClockOut.timeOut, '21:15')
})

test('F1 & F2 wiring: attendanceApi never stamps now() into checked_out_at on absent and CrewSettingsPanel defaults shift_end to 20:00', () => {
  const apiSrc = readFileSync(resolve(ROOT, 'src/queue/attendanceApi.js'), 'utf8')
  const overrideFn = apiSrc.slice(apiSrc.indexOf('export async function adminOverrideAttendance'))
  assert.doesNotMatch(overrideFn, /checked_out_at:[^\n]*new Date\(\)\.toISOString\(\)/)
  const panelSrc = readFileSync(resolve(ROOT, 'src/pages/crew/CrewAttendancePanels.jsx'), 'utf8')
  assert.match(panelSrc, /DEFAULT_SHIFT_END/)
  assert.doesNotMatch(panelSrc, /shift_end:\s*'18:00'/)
})

// ============================================================================
// F3 · Remove Year from Team Leader intake
// ============================================================================

test('F3: Team Leader queue intake hides Vehicle Year while non-TL roles preserve optional Year', () => {
  assert.equal(showVehicleYearInQueueIntake({ role: 'team_lead' }), false)
  assert.equal(showVehicleYearInQueueIntake({ role: 'staff', temp_role: 'team_lead', temp_role_date: '2099-01-01' }), false)
  assert.equal(showVehicleYearInQueueIntake({ role: 'BossMich' }), true)
  assert.equal(showVehicleYearInQueueIntake({ role: 'operations_lead' }), true)
})

test('F3 wiring: OperationsPages gates the Year FormField behind showVehicleYearInQueueIntake', () => {
  const opsSrc = readFileSync(resolve(ROOT, 'src/pages/OperationsPages.jsx'), 'utf8')
  assert.match(opsSrc, /showVehicleYearInQueueIntake\(profile\)/)
  assert.match(opsSrc, /showVehicleYear\s*\?\s*[\s\S]*?<FormField\s+label="Year"/)
})

// ============================================================================
// F4 · Guided step-by-step ticket wizard for existing queue tickets
// ============================================================================

test('F4: modal queue ticket uses a 3-step wizard (Details & Crew -> Notes -> Actions) while full page stays expanded', () => {
  assert.equal(shouldUseQueueTicketWizard({ variant: 'modal', finished: false }), true)
  assert.equal(shouldUseQueueTicketWizard({ variant: 'page', finished: false }), false)
  assert.equal(shouldUseQueueTicketWizard({ variant: 'modal', finished: true }), false)

  const editSteps = getQueueTicketWizardSteps({ showEditActions: true, finished: false })
  assert.deepEqual(
    editSteps.map((s) => s.key),
    ['details', 'notes', 'actions'],
  )

  const viewSteps = getQueueTicketWizardSteps({ showEditActions: false, finished: false })
  assert.deepEqual(
    viewSteps.map((s) => s.key),
    ['details', 'notes'],
  )
})

test('F4 wiring: QueueTicketEditor labels section navigation and Back/Next controls in modal mode', () => {
  const editorSrc = readFileSync(resolve(ROOT, 'src/components/QueueTicketEditor.jsx'), 'utf8')
  assert.match(editorSrc, /shouldUseQueueTicketWizard/)
  assert.match(editorSrc, /getQueueTicketWizardSteps/)
  assert.match(editorSrc, /aria-label=\{teamLeadFlow \? 'Ticket sections' : 'Ticket wizard steps'\}/)
  assert.match(editorSrc, /aria-label=\{item\.title\}/)
})

// ============================================================================
// F5 · POS voucher code application + receipt reconciliation (4.3)
//      Preserves working regular POS discount (applyAdHocDiscount)
// ============================================================================

test('F5: walk-in POS promo voucher discounts eligible lines, validates cleanly, and reconciles Subtotal = Total + Discount', () => {
  const services = [
    { id: 'svc-wash', name: 'Signature Wash', pay_category: 'wash', price_minor: 50000 },
  ]
  const cart = [
    {
      key: 'service-svc-wash',
      id: 'svc-wash',
      item_type: 'service',
      catalog_kind: 'service',
      name: 'Signature Wash',
      pay_category: 'wash',
      quantity: 1,
      list_price_minor: 50000,
      unit_price_minor: 50000,
      price_minor: 50000,
      from_handoff: false,
    },
  ]

  const applied = applyPosPromoVoucherToCart(cart, {
    voucher_id: 'v-1',
    code: 'VKWT5E',
    title: '10% Off',
    discount_minor: 5000,
    eligible_service_ids: ['svc-wash'],
  })
  assert.equal(applied.ok, true)
  assert.equal(applied.cart[0].unit_price_minor, 45000)
  assert.equal(applied.cart[0].list_price_minor, 50000)
  assert.equal(applied.cart[0].promo_discount_minor, 5000)
  assert.equal(displayPosLineListMinor(applied.cart[0]), 50000)

  const breakdown = summarizePosBreakdown(applied.cart)
  assert.equal(breakdown.totalMinor, 45000)
  assert.equal(breakdown.promoMinor, 5000)
  assert.equal(breakdown.subtotalMinor, 50000)
  assert.equal(breakdown.subtotalMinor, breakdown.totalMinor + breakdown.promoMinor)

  const gate = validatePosSaleCart(applied.cart, {
    paymentMethod: 'cash',
    catalog: { services, products: [] },
    isHandoff: false,
  })
  assert.equal(gate.ok, true)

  const cleared = clearPosPromoVoucherFromCart(applied.cart)
  assert.equal(cleared[0].unit_price_minor, 50000)
  assert.equal(cleared[0].promo_discount_minor, 0)
})

test('F5: regular ad-hoc POS discount remains preserved alongside voucher support', () => {
  const cart = [
    {
      key: 'product-p1',
      id: 'p1',
      item_type: 'product',
      name: 'Iced Latte',
      quantity: 1,
      list_price_minor: 15000,
      unit_price_minor: 15000,
      price_minor: 15000,
      from_handoff: false,
    },
  ]
  const res = applyAdHocDiscount(cart, { percent: 10, reason: 'Senior citizen' })
  assert.equal(res.ok, true)
  assert.equal(res.cart[0].unit_price_minor, 13500)
  const breakdown = summarizePosBreakdown(res.cart)
  assert.equal(breakdown.discountMinor, 1500)
  assert.equal(breakdown.totalMinor, 13500)
  assert.equal(breakdown.subtotalMinor, 15000)
})

test('F5 wiring: PosPage provides Apply button for voucher code and recomputes breakdown from saleCart', () => {
  const posSrc = readFileSync(resolve(ROOT, 'src/pages/PosPage.jsx'), 'utf8')
  assert.match(posSrc, /applyPosVoucher/)
  assert.match(posSrc, /preview_pos_promo_voucher/)
  assert.match(posSrc, /consume_pos_sale_promo_voucher/)
  assert.match(posSrc, /summarizePosBreakdown\(saleCart/)
})

// ============================================================================
// F6 · Single selection per detailing service on the same job (6.1)
// ============================================================================

test('F6: detailing service (Ceramic Coating) cannot be selected repeatedly or incremented above qty 1', () => {
  const ceramicSmall = {
    key: 'service-ceramic-1-small',
    catalog_item_key: 'service-ceramic-1',
    id: 'ceramic-1',
    item_type: 'service',
    catalog_kind: 'detailing',
    pay_category: 'detailing',
    name: 'Ultimate Ceramic Coating',
    vehicle_size: 'small',
    quantity: 1,
    list_price_minor: 1650000,
    unit_price_minor: 1650000,
    price_minor: 1650000,
    from_handoff: false,
  }
  const ceramicMedium = {
    ...ceramicSmall,
    key: 'service-ceramic-1-medium',
    vehicle_size: 'medium',
    list_price_minor: 1950000,
    unit_price_minor: 1950000,
    price_minor: 1950000,
  }

  assert.equal(isDetailingPosLine(ceramicSmall), true)
  assert.equal(canChangePosCartLineQuantity(ceramicSmall), false)
  assert.equal(canRemovePosCartLine(ceramicSmall), true)

  const first = addLineToPosCart([], ceramicSmall)
  assert.equal(first.ok, true)
  assert.equal(first.cart.length, 1)
  assert.equal(first.cart[0].quantity, 1)

  // Clicking same ceramic coating again is blocked
  const second = addLineToPosCart(first.cart, ceramicSmall)
  assert.equal(second.ok, false)
  assert.equal(second.duplicate, true)
  assert.equal(second.cart.length, 1)
  assert.equal(second.cart[0].quantity, 1)

  // Clicking same ceramic coating with another size is ALSO blocked on the same job
  const otherSize = addLineToPosCart(first.cart, ceramicMedium)
  assert.equal(otherSize.ok, false)
  assert.equal(otherSize.duplicate, true)
  assert.equal(otherSize.cart.length, 1)

  // Stepper cannot bump detailing qty > 1, but setting qty 0 removes it
  const triedBump = setPosCartLineQuantity(first.cart, ceramicSmall.key, 2)
  assert.equal(triedBump[0].quantity, 1)
  const removed = setPosCartLineQuantity(first.cart, ceramicSmall.key, 0)
  assert.equal(removed.length, 0)

  // validatePosSaleCart rejects tampered cart with duplicate detailing or qty > 1
  const badDup = validatePosSaleCart([ceramicSmall, ceramicMedium], {
    paymentMethod: 'cash',
    catalog: { services: [{ id: 'ceramic-1', pay_category: 'detailing', price_minor: 1950000, size_prices: { small: 1650000, medium: 1950000 } }], products: [] },
  })
  assert.equal(badDup.ok, false)

  const badQty = validatePosSaleCart([{ ...ceramicSmall, quantity: 2 }], {
    paymentMethod: 'cash',
    catalog: { services: [{ id: 'ceramic-1', pay_category: 'detailing', price_minor: 1950000, size_prices: { small: 1650000, medium: 1950000 } }], products: [] },
  })
  assert.equal(badQty.ok, false)
})

// ============================================================================
// F7 · Returned POS order crew reassignment & direct resend / redo Start (4.5)
// ============================================================================

test('F7: crew assignment is allowed in waiting, in_progress, final_checking, and redo; only waiting auto-starts', () => {
  assert.equal(canAssignCrewAtStatus('waiting'), true)
  assert.equal(canAssignCrewAtStatus('in_progress'), true)
  assert.equal(canAssignCrewAtStatus('final_checking'), true)
  assert.equal(canAssignCrewAtStatus('redo'), true)
  assert.equal(canAssignCrewAtStatus('for_payment'), false)
  assert.equal(canAssignCrewAtStatus('completed'), false)
  assert.equal(canAssignCrewAtStatus('cancelled'), false)

  assert.equal(shouldAutoStartOnCrewAssign('waiting'), true)
  assert.equal(shouldAutoStartOnCrewAssign('final_checking'), false)
  assert.equal(shouldAutoStartOnCrewAssign('redo'), false)

  assert.equal(
    canResendReturnedTicketDirectly('final_checking', { canManageQueue: true, canPushToPayment: true }),
    true,
  )
  assert.equal(
    canResendReturnedTicketDirectly('final_checking', { canManageQueue: true, canPushToPayment: false }),
    false,
  )
})

// ============================================================================
// /find-bugs Regression Hardening — POS voucher mixed cart, stacking & qty sync
// ============================================================================

test('F5 edge: mixed walk-in cart applies category-restricted percent voucher ONLY to eligible pool', () => {
  const mixedCart = [
    {
      key: 'service-wash-1-medium',
      id: 'svc-wash',
      item_type: 'service',
      catalog_kind: 'service',
      pay_category: 'wash',
      name: 'Carwash',
      quantity: 1,
      list_price_minor: 35000,
      unit_price_minor: 35000,
      price_minor: 35000,
      from_handoff: false,
    },
    {
      key: 'service-ceramic-1-medium',
      id: 'svc-ceramic',
      item_type: 'service',
      catalog_kind: 'detailing',
      pay_category: 'detailing',
      name: 'Ultimate Ceramic Coating',
      quantity: 1,
      list_price_minor: 1950000,
      unit_price_minor: 1950000,
      price_minor: 1950000,
      from_handoff: false,
    },
  ]
  // Server preview received combined service subtotal (1,985,000) and returned 10% = 198,500
  // alongside discount_kind='percent', discount_percent=10, eligible_service_ids=['svc-ceramic'].
  const applied = applyPosPromoVoucherToCart(mixedCart, {
    voucher_id: 'v-det',
    code: 'VK24YK',
    title: '10% Off Detailing',
    discount_kind: 'percent',
    discount_percent: 10,
    discount_minor: 198500,
    eligible_service_ids: ['svc-ceramic'],
  })
  assert.equal(applied.ok, true)
  // Must discount ONLY 10% of Ceramic (195,000), NOT 10% of Carwash+Ceramic (198,500)
  assert.equal(applied.appliedMinor, 195000)
  assert.equal(applied.cart[0].unit_price_minor, 35000)
  assert.equal(applied.cart[1].unit_price_minor, 1755000)

  const breakdown = summarizePosBreakdown(applied.cart)
  assert.equal(breakdown.subtotalMinor, 1985000)
  assert.equal(breakdown.promoMinor, 195000)
  assert.equal(breakdown.totalMinor, 1790000)
  assert.equal(breakdown.totalMinor + breakdown.promoMinor, breakdown.subtotalMinor)
})

test('F5 edge: regular POS discount and walk-in voucher never double-count in summarizePosBreakdown', () => {
  const baseCart = [
    {
      key: 'service-wash-1-medium',
      id: 'svc-wash',
      item_type: 'service',
      name: 'Carwash',
      quantity: 1,
      list_price_minor: 35000,
      unit_price_minor: 35000,
      price_minor: 35000,
      from_handoff: false,
    },
  ]

  // Case A: regular 10% ad-hoc discount FIRST, then 10% walk-in voucher SECOND
  const adhocFirst = applyAdHocDiscount(baseCart, { percent: 10, reason: 'Senior citizen' })
  assert.equal(adhocFirst.ok, true)
  const thenVoucher = applyPosPromoVoucherToCart(adhocFirst.cart, {
    voucher_id: 'v-10',
    code: 'SAVE10',
    discount_kind: 'percent',
    discount_percent: 10,
    discount_minor: 3150,
    eligible_service_ids: ['svc-wash'],
  })
  assert.equal(thenVoucher.ok, true)
  const bA = summarizePosBreakdown(thenVoucher.cart)
  assert.equal(bA.discountMinor, 3500)
  assert.equal(bA.promoMinor, 3150)
  assert.equal(bA.totalMinor, 28350)
  assert.equal(bA.subtotalMinor, 35000)

  // Case B: walk-in voucher FIRST, then regular 10% ad-hoc discount SECOND
  const voucherFirst = applyPosPromoVoucherToCart(baseCart, {
    voucher_id: 'v-10',
    code: 'SAVE10',
    discount_kind: 'percent',
    discount_percent: 10,
    discount_minor: 3500,
    eligible_service_ids: ['svc-wash'],
  })
  assert.equal(voucherFirst.ok, true)
  const thenAdhoc = applyAdHocDiscount(voucherFirst.cart, { percent: 10, reason: 'Senior citizen' })
  assert.equal(thenAdhoc.ok, true)
  const bB = summarizePosBreakdown(thenAdhoc.cart)
  assert.equal(bB.promoMinor, 0)
  assert.equal(bB.discountMinor, 3500)
  assert.equal(bB.totalMinor, 31500)
  assert.equal(bB.subtotalMinor, 35000)
  assert.equal(thenAdhoc.cart[0].promo_voucher_code, undefined)
})

test('F5 edge: changing qty or re-adding a walk-in vouchered service clears stale promo discount and keeps subtotal exact', () => {
  const baseLine = {
    key: 'service-wash-1-medium',
    id: 'svc-wash',
    item_type: 'service',
    name: 'Carwash',
    quantity: 1,
    list_price_minor: 35000,
    unit_price_minor: 35000,
    price_minor: 35000,
    from_handoff: false,
  }
  const vouchered = applyPosPromoVoucherToCart([baseLine], {
    voucher_id: 'v-50',
    code: 'FLAT50',
    discount_kind: 'fixed',
    discount_amount_minor: 5000,
    discount_minor: 5000,
    eligible_service_ids: ['svc-wash'],
  })
  assert.equal(vouchered.ok, true)

  // Stepper bumps qty 1 -> 2
  const stepped = setPosCartLineQuantity(vouchered.cart, baseLine.key, 2)
  assert.equal(stepped[0].quantity, 2)
  assert.equal(stepped[0].unit_price_minor, 35000)
  assert.equal(stepped[0].promo_discount_minor, 0)
  const bStepped = summarizePosBreakdown(stepped)
  assert.equal(bStepped.totalMinor, 70000)
  assert.equal(bStepped.subtotalMinor, 70000)
  assert.equal(bStepped.promoMinor, 0)

  // Tapping the same non-detailing service again from catalog also clears stale promo cleanly
  const reAdded = addLineToPosCart(vouchered.cart, baseLine)
  assert.equal(reAdded.ok, true)
  assert.equal(reAdded.cart[0].quantity, 2)
  assert.equal(reAdded.cart[0].unit_price_minor, 35000)
  assert.equal(reAdded.cart[0].promo_discount_minor, 0)
  const bReAdded = summarizePosBreakdown(reAdded.cart)
  assert.equal(bReAdded.subtotalMinor, 70000)
  assert.equal(bReAdded.totalMinor, 70000)
})
