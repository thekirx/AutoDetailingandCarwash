import assert from 'node:assert/strict'
import {
  applyAdHocDiscount,
  buildHandoffCartLine,
  buildPosSalePayload,
  canChangePosCartLineQuantity,
  canRemovePosCartLine,
  cashTenderCoversTotal,
  priceCartForMembership,
  removePosCartLine,
  setPosCartLineQuantity,
  splitCashGcash,
  stepPosCartLineQuantity,
  POS_MAX_LINE_QUANTITY,
  resolveMembershipUnitPrice,
  serviceMatchesIncluded,
  keepQueueHandoffWhenAdding,
  openHandoffInCart,
} from '../src/lib/posSale.js'

const walkIn = buildPosSalePayload({
  branch: 'bacoor',
  customerId: '',
  paymentMethod: 'cash',
  cart: [{ item_type: 'service', id: 'svc-1', name: 'Wash', quantity: 1, unit_price_minor: 35000 }],
  activeHandoff: null,
})
assert.equal(walkIn.booking_id, null)
assert.equal(walkIn.pos_handoff_id, null)
assert.equal(walkIn.customer_id, null)
assert.equal(walkIn.notes, null)

const handoff = buildPosSalePayload({
  branch: 'bacoor',
  customerId: '',
  paymentMethod: 'gcash',
  notes: 'Walk-in: Ana · Plate ABC123',
  cart: [{ item_type: 'service', id: 'svc-1', name: 'Wash', quantity: 1, unit_price_minor: 35000 }],
  activeHandoff: {
    id: 'hand-1',
    booking_id: 'book-1',
    bookings: { customer_id: 'cust-1' },
  },
})
assert.equal(handoff.booking_id, 'book-1')
assert.equal(handoff.pos_handoff_id, 'hand-1')
assert.equal(handoff.customer_id, 'cust-1')
assert.equal(handoff.payment_method, 'gcash')
assert.equal(handoff.notes, 'Walk-in: Ana · Plate ABC123')

const handoffWithAddon = buildPosSalePayload({
  branch: 'bacoor',
  paymentMethod: 'cash',
  cart: [
    { item_type: 'service', id: 'svc-base', name: 'Wash', quantity: 1, unit_price_minor: 35000, from_handoff: true },
    { item_type: 'service', id: 'svc-addon', name: 'Interior Detail', quantity: 1, unit_price_minor: 5000 },
  ],
  activeHandoff: { id: 'hand-addon', booking_id: 'book-addon' },
})
assert.equal(handoffWithAddon.lines[0].is_ticket_service, true)
assert.equal(handoffWithAddon.lines[1].is_ticket_service, false)
assert.equal(keepQueueHandoffWhenAdding({ item_type: 'service' }), true)
assert.deepEqual(
  openHandoffInCart([{ key: 'addon', item_type: 'service', id: 'svc-addon' }], [{ key: 'ticket', from_handoff: true }]).map((line) => line.key),
  ['ticket', 'addon'],
)

const loyalty = buildPosSalePayload({
  branch: 'bacoor',
  customerId: 'cust-2',
  paymentMethod: 'cash',
  notes: 'Includes loyalty award line',
  cart: [
    { item_type: 'service', id: 'svc-1', name: 'Wash', quantity: 1, unit_price_minor: 35000 },
    {
      item_type: 'service',
      id: 'svc-2',
      name: 'Interior (loyalty award)',
      quantity: 1,
      unit_price_minor: 99900,
      is_loyalty_award: true,
    },
  ],
  activeHandoff: null,
})
assert.equal(loyalty.lines[1].unit_price_minor, 0)
assert.equal(loyalty.lines[1].is_loyalty_award, true)
assert.equal(loyalty.lines[0].unit_price_minor, 35000)

const birthday = buildPosSalePayload({
  branch: 'bacoor',
  customerId: 'cust-3',
  paymentMethod: 'cash',
  cart: [
    {
      item_type: 'service',
      id: 'svc-2',
      name: 'Wash (birthday)',
      quantity: 1,
      unit_price_minor: 99900,
      is_birthday_award: true,
    },
  ],
})
assert.equal(birthday.lines[0].unit_price_minor, 0)
assert.equal(birthday.lines[0].is_loyalty_award, true)
assert.equal(birthday.lines[0].is_birthday_award, true)

// Missing booking.service_id must NOT fall back to handoff UUID
const orphan = buildHandoffCartLine({
  handoff: {
    id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    amount_minor: 25000,
    bookings: { vehicle_plate: 'XYZ 123', final_price_minor: 25000 },
  },
  services: [{ id: 'svc-1', name: 'Wash' }],
})
assert.equal(orphan.id, null)
assert.equal(orphan.missing_service, true)
assert.notEqual(orphan.id, orphan.key)
assert.equal(orphan.unit_price_minor, 25000)
assert.equal(orphan.from_handoff, true)

const linked = buildHandoffCartLine({
  handoff: {
    id: 'hand-9',
    bookings: { service_id: 'svc-1', vehicle_plate: 'ABC', final_price_minor: 10000 },
  },
  services: [{ id: 'svc-1', name: 'Premium Wash', pay_category: 'wash' }],
  amountMinor: 12000,
})
assert.equal(linked.id, 'svc-1')
assert.equal(linked.name, 'Premium Wash')
assert.equal(linked.missing_service, false)
assert.equal(linked.unit_price_minor, 12000)
assert.equal(linked.pay_category, 'wash')

const nullServicePayload = buildPosSalePayload({
  branch: 'bacoor',
  customerId: '',
  paymentMethod: 'cash',
  cart: [orphan],
  activeHandoff: { id: 'hand-1', booking_id: 'book-1' },
})
assert.equal(nullServicePayload.lines[0].service_id, null)

assert.equal(serviceMatchesIncluded('Premium Car Wash', ['premium car wash']), true)
assert.equal(serviceMatchesIncluded('Detail', ['Wash']), false)

const discounted = resolveMembershipUnitPrice({
  itemType: 'service',
  serviceName: 'Wash',
  listPriceMinor: 10000,
  membershipsEnabled: true,
  discountPercent: 10,
})
assert.equal(discounted.unit_price_minor, 9000)
assert.equal(discounted.membership_discount_applied, true)

const included = resolveMembershipUnitPrice({
  itemType: 'service',
  serviceName: 'Premium Car Wash',
  listPriceMinor: 15000,
  membershipsEnabled: true,
  includedServices: ['Premium Car Wash'],
})
assert.equal(included.unit_price_minor, 0)
assert.equal(included.is_membership_included, true)

const handoffKept = resolveMembershipUnitPrice({
  itemType: 'service',
  serviceName: 'Wash',
  listPriceMinor: 10000,
  fromHandoff: true,
  membershipsEnabled: true,
  discountPercent: 50,
})
assert.equal(handoffKept.unit_price_minor, 10000)

const pricedCart = priceCartForMembership(
  [
    { key: '1', item_type: 'service', name: 'Wash', quantity: 1, unit_price_minor: 10000, list_price_minor: 10000 },
    { key: '2', item_type: 'product', name: 'Wax', quantity: 1, unit_price_minor: 5000, list_price_minor: 5000 },
  ],
  { membershipsEnabled: true, discountPercent: 20, includedServices: [] },
)
assert.equal(pricedCart[0].unit_price_minor, 8000)
assert.equal(pricedCart[1].unit_price_minor, 5000)

const memberPayload = buildPosSalePayload({
  branch: 'bacoor',
  customerId: 'cust-9',
  paymentMethod: 'cash',
  cart: [
    {
      item_type: 'service',
      id: 'svc-1',
      name: 'Premium Car Wash',
      quantity: 1,
      unit_price_minor: 0,
      is_membership_included: true,
    },
  ],
  activeHandoff: null,
})
assert.equal(memberPayload.lines[0].is_membership_included, true)
assert.equal(memberPayload.lines[0].unit_price_minor, 0)

const locked = { key: 'h1', from_handoff: true, name: 'Wash' }
const freeLine = { key: 'm1', from_handoff: false, name: 'Merch' }
assert.equal(canRemovePosCartLine(locked), false)
assert.equal(canRemovePosCartLine(freeLine), true)
assert.equal(removePosCartLine([locked, freeLine], 'h1').length, 2)
assert.equal(removePosCartLine([locked, freeLine], 'm1').length, 1)

const noReason = applyAdHocDiscount(
  [{ key: 'a', unit_price_minor: 10000, list_price_minor: 10000, quantity: 1 }],
  { percent: 10, reason: 'x' },
)
assert.equal(noReason.ok, false)

const disc = applyAdHocDiscount(
  [
    { key: 'a', unit_price_minor: 10000, list_price_minor: 10000, quantity: 1, from_handoff: false },
    { key: 'b', unit_price_minor: 20000, list_price_minor: 20000, quantity: 1, from_handoff: true },
  ],
  { percent: 10, reason: 'promo walk-in' },
)
assert.equal(disc.ok, true)
assert.equal(disc.cart[0].unit_price_minor, 9000)
assert.equal(disc.cart[1].unit_price_minor, 20000)
assert.ok(disc.audit.reason)

// Order-panel quantity steppers (Square-pattern POS Counter).
const qtyCart = [
  { key: 'h1', from_handoff: true, name: 'Wash', quantity: 1 },
  { key: 'm1', from_handoff: false, name: 'Coffee', quantity: 2 },
]
assert.equal(canChangePosCartLineQuantity(qtyCart[0]), false)
assert.equal(canChangePosCartLineQuantity(qtyCart[1]), true)

// Handoff lines ignore the steppers entirely.
assert.equal(setPosCartLineQuantity(qtyCart, 'h1', 5)[0].quantity, 1)
assert.equal(stepPosCartLineQuantity(qtyCart, 'h1', 1)[0].quantity, 1)

// Ordinary lines step up and down.
assert.equal(stepPosCartLineQuantity(qtyCart, 'm1', 1)[1].quantity, 3)
assert.equal(stepPosCartLineQuantity(qtyCart, 'm1', -1)[1].quantity, 1)

// Stepping a line to zero drops it, rather than leaving a 0 x line on the receipt.
const stepped = stepPosCartLineQuantity(
  [{ key: 'm1', from_handoff: false, name: 'Coffee', quantity: 1 }],
  'm1',
  -1,
)
assert.equal(stepped.length, 0)
assert.equal(setPosCartLineQuantity(qtyCart, 'm1', 0).length, 1)

// Mis-taps are capped, and unknown keys leave the cart alone.
assert.equal(setPosCartLineQuantity(qtyCart, 'm1', 5000)[1].quantity, POS_MAX_LINE_QUANTITY)
assert.equal(setPosCartLineQuantity(qtyCart, 'nope', 3).length, 2)
assert.equal(setPosCartLineQuantity(qtyCart, 'm1', Number.NaN).length, 1)

// Cash checkout stays disabled until the tender covers the order total; ₱0 totals need no cash input.
assert.equal(cashTenderCoversTotal('cash', 9999, 10000), false)
assert.equal(cashTenderCoversTotal('cash', 10000, 10000), true)
assert.equal(cashTenderCoversTotal('cash', 12000, 10000), true)
assert.equal(cashTenderCoversTotal('cash', Number.NaN, 10000), false)
assert.equal(cashTenderCoversTotal('cash', null, 0), true)
assert.equal(cashTenderCoversTotal('cash', Number.NaN, 0), true)
assert.equal(cashTenderCoversTotal('gcash', 0, 10000), true)

const split = splitCashGcash({ totalMinor: 10000, cashMinor: 4000, gcashMinor: 6000 })
assert.equal(split.ok, true)
assert.equal(splitCashGcash({ totalMinor: 10000, cashMinor: 10000, gcashMinor: 0 }).ok, false)
assert.equal(splitCashGcash({ totalMinor: 10000, cashMinor: 3000, gcashMinor: 3000 }).ok, false)
const splitPayload = buildPosSalePayload({
  branch: 'bacoor',
  paymentMethod: 'split',
  cashMinor: 4000,
  gcashMinor: 6000,
  paymentRef: 'GC-9911',
  cart: [{ item_type: 'service', id: 'svc-1', name: 'Wash', quantity: 1, unit_price_minor: 10000 }],
})
assert.equal(splitPayload.payment_method, 'split')
assert.equal(splitPayload.cash_minor, 4000)
assert.equal(splitPayload.gcash_minor, 6000)
assert.equal(splitPayload.payment_ref, 'GC-9911')
assert.equal(walkIn.cash_minor, null)
assert.equal(walkIn.payment_method, 'cash')

console.log('posSale.buildPosSalePayload + handoff cart: ok')
