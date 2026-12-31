import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { posCounterSource } from './helpers/posSource.js'
import { ROLES, canDiscountPosSale } from '../src/auth/permissions.js'
import {
  activeBookingPromoDiscountMinor,
  assertBranchAdminCart,
  buildHandoffCartLine,
  buildPosSalePayload,
  detachHandoffFromCart,
  displayPosLineListMinor,
  openHandoffInCart,
  parsePosDraft,
  sanitizeBranchAdminCart,
  serializePosDraft,
  summarizePosBreakdown,
  summarizePosCart,
} from '../src/lib/posSale.js'
import { POS_SHELL_TABS, formatQueueTicket, resolvePosShellTab } from '../src/lib/posInsights.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const ticketLine = { key: 'handoff-h1', item_type: 'service', id: 's1', name: 'Wash', quantity: 1, unit_price_minor: 50000, from_handoff: true }
const coffee = { key: 'p-coffee', item_type: 'product', id: 'p1', name: 'Latte', quantity: 2, unit_price_minor: 15000, list_price_minor: 15000 }
const walkInService = { key: 's2-medium', item_type: 'service', id: 's2', name: 'Interior', quantity: 1, unit_price_minor: 30000 }

describe('POS combined checkout — ticket + add-ons on one sale', () => {
  it('opening a ticket keeps existing add-ons and replaces old ticket lines', () => {
    const oldTicket = { ...ticketLine, key: 'handoff-old' }
    const next = openHandoffInCart([oldTicket, walkInService, coffee], [ticketLine])
    assert.deepEqual(next.map((l) => l.key), ['handoff-h1', 's2-medium', 'p-coffee'])
  })

  it('detaching a ticket removes only its locked lines', () => {
    assert.deepEqual(detachHandoffFromCart([ticketLine, coffee]).map((l) => l.key), ['p-coffee'])
  })

  it('summarizes ticket vs add-ons vs savings for the order summary', () => {
    const discounted = { ...coffee, key: 'p-cap', quantity: 1, list_price_minor: 20000, unit_price_minor: 18000, adhoc_discount_applied: true }
    const member = { ...walkInService, list_price_minor: 30000, unit_price_minor: 27000, membership_discount_applied: true }
    const s = summarizePosCart([ticketLine, coffee, discounted, member])
    assert.equal(s.ticketMinor, 50000)
    assert.equal(s.addOnMinor, 30000 + 18000 + 27000)
    assert.equal(s.discountMinor, 2000)
    assert.equal(s.memberMinor, 3000)
    assert.equal(s.totalMinor, 50000 + 75000)
    assert.equal(s.ticketCount, 1)
    assert.equal(s.addOnCount, 4)
  })

  it('a merch add-on on a ticket posts as one sale linked to booking, handoff and customer', () => {
    const payload = buildPosSalePayload({
      branch: 'bacoor',
      paymentMethod: 'cash',
      cart: [ticketLine, coffee],
      activeHandoff: { id: 'h1', booking_id: 'b1', bookings: { customer_id: 'c1', vehicle_plate: 'ABC 123' } },
    })
    assert.equal(payload.booking_id, 'b1')
    assert.equal(payload.pos_handoff_id, 'h1')
    assert.equal(payload.customer_id, 'c1')
    assert.deepEqual(
      payload.lines.map((l) => [l.item_type, l.service_id, l.product_id]),
      [['service', 's1', null], ['product', null, 'p1']],
    )
  })

  it('the cart draft remembers the open ticket so a reload stays linked', () => {
    const handoff = { id: 'h1', booking_id: 'b1', bookings: { queue_number: 7 } }
    const draft = parsePosDraft(serializePosDraft('bacoor', { cart: [ticketLine], activeHandoff: handoff }), 'bacoor')
    assert.deepEqual(draft.activeHandoff, handoff)
    assert.equal(parsePosDraft(serializePosDraft('bacoor', { cart: [] }), 'bacoor').activeHandoff, null)
  })
})

describe('POS combined checkout — roles and shell', () => {
  it('Branch Admin cannot discount; Super Admin and ASA with POS can', () => {
    assert.equal(canDiscountPosSale({ role: ROLES.ADMIN }), false)
    assert.equal(canDiscountPosSale({ role: ROLES.SUPER_ADMIN }), true)
    assert.equal(canDiscountPosSale({ role: ROLES.ASSISTANT_SUPER_ADMIN, permission_grants: { pos: true } }), true)
    assert.equal(canDiscountPosSale({ role: ROLES.ASSISTANT_SUPER_ADMIN, permission_grants: { pos: false } }), false)
    assert.equal(canDiscountPosSale(null), false)
  })

  it('Pay queue merges into Sell — no pending tab, legacy links land on checkout', () => {
    assert.equal(POS_SHELL_TABS.includes('pending'), false)
    assert.equal(resolvePosShellTab('pending'), 'checkout')
  })

  it('formats the queue ticket number', () => {
    assert.equal(formatQueueTicket({ queue_number: 7 }), 'Q-007')
    assert.equal(formatQueueTicket({}), 'Queue')
  })

  it('PosPage lists open tickets beside the catalogue and gates discount by role', () => {
    const pos = readFileSync(join(root, 'src/pages/PosPage.jsx'), 'utf8')
    assert.doesNotMatch(pos, /id: 'pending'/)
    assert.doesNotMatch(pos, /resolvePosLandingTab/)
    assert.match(pos, /<PosOpenTickets/)
    assert.match(pos, /canDiscountPosSale\(profile\)/)
    assert.match(pos, /openHandoffInCart/)
    assert.match(pos, /detachHandoffFromCart/)
    assert.match(pos, /sanitizeBranchAdminCart/)
    assert.match(pos, /assertBranchAdminCart/)
    assert.match(pos, /writePosDraft\(branch, \{[^}]*activeHandoff/)
  })

  it('Branch Admin cart keeps ticket add-ons, blocks services without a ticket, and clears discounts', () => {
    const dirty = [
      ticketLine,
      coffee,
      walkInService,
      {
        ...coffee,
        key: 'p-disc',
        list_price_minor: 15000,
        unit_price_minor: 10000,
        adhoc_discount_applied: true,
        adhoc_discount_reason: 'friend',
      },
    ]
    const clean = sanitizeBranchAdminCart(dirty)
    assert.deepEqual(clean.map((l) => l.key), ['handoff-h1', 'p-coffee', 's2-medium', 'p-disc'])
    assert.equal(clean.find((l) => l.key === 'p-disc').unit_price_minor, 15000)
    assert.equal(clean.find((l) => l.key === 'p-disc').adhoc_discount_applied, false)
    assert.equal(assertBranchAdminCart(clean, { isBranchAdmin: true, hasHandoff: true }).ok, true)
    assert.equal(assertBranchAdminCart([ticketLine, coffee], { isBranchAdmin: true, hasHandoff: true }).ok, true)
    assert.equal(assertBranchAdminCart([walkInService], { isBranchAdmin: true }).ok, false)
    assert.equal(assertBranchAdminCart([ticketLine, coffee], { isBranchAdmin: false }).ok, true)
    assert.match(
      assertBranchAdminCart([{ ...coffee, adhoc_discount_applied: true }], { isBranchAdmin: true }).error,
      /cannot discount/i,
    )
  })

  it('RPC migration allows catalog service add-ons only with an open ticket', () => {
    const sql = readFileSync(join(root, 'supabase/migrations/20261218120000_pos_service_addons.sql'), 'utf8')
    assert.match(sql, /assert_branch_admin_pos_cart/)
    assert.match(sql, /Open a queue ticket before adding services or packages/)
    assert.match(sql, /Service or package is not active in the catalog/)
    assert.match(sql, /cannot apply POS discounts/)
    assert.match(sql, /coalesce\(\(line->>''is_ticket_service''\)::boolean, false\)/)
  })

  it('Itemized breakdown keeps Subtotal - discounts - promo = Total Due with 2 services, 2 products, voucher and discount', () => {
    const svc1 = buildHandoffCartLine({
      handoff: {
        id: 'h1',
        amount_minor: 75000,
        bookings: {
          id: 'b1',
          service_id: 's1',
          price_minor: 30000,
          final_price_minor: 25000,
          promo_voucher_id: 'v1',
          promo_discount_minor: 5000,
        },
      },
      services: [{ id: 's1', name: 'Wash', pay_category: 'wash' }],
      amountMinor: 25000,
    })
    const svc2 = buildHandoffCartLine({
      handoff: {
        id: 'h1',
        amount_minor: 75000,
        bookings: { id: 'b2', service_id: 's2', price_minor: 50000, final_price_minor: 50000 },
      },
      services: [{ id: 's2', name: 'Wax', pay_category: 'general' }],
      amountMinor: 50000,
    })
    const prodA = { key: 'p-a', item_type: 'product', id: 'pa', name: 'Towel', quantity: 3, list_price_minor: 10000, unit_price_minor: 10000 }
    const prodB = {
      key: 'p-b',
      item_type: 'product',
      id: 'pb',
      name: 'Shampoo',
      quantity: 1,
      list_price_minor: 20000,
      unit_price_minor: 15000,
      adhoc_discount_applied: true,
      adhoc_discount_reason: 'bundle deal',
    }
    const cart = [svc1, svc2, prodA, prodB]
    const bd = summarizePosBreakdown(cart, { booking: { id: 'b1', price_minor: 30000, final_price_minor: 25000, promo_voucher_id: 'v1', promo_discount_minor: 5000 } })
    assert.equal(displayPosLineListMinor(svc1), 30000)
    assert.equal(displayPosLineListMinor(svc2), 50000)
    assert.equal(bd.promoMinor, 5000)
    assert.equal(bd.discountMinor, 5000)
    assert.equal(bd.prePromoTicketMinor, 80000)
    assert.equal(bd.preDiscountAddOnMinor, 50000)
    assert.equal(bd.prePromoTicketMinor + bd.preDiscountAddOnMinor, bd.subtotalMinor)
    assert.equal(bd.subtotalMinor, 130000)
    assert.equal(bd.totalMinor, 120000)
    assert.equal(bd.subtotalMinor - bd.discountMinor - bd.memberMinor - bd.promoMinor, bd.totalMinor)

    const posSource = posCounterSource(root)
    assert.match(posSource, /cartBreakdown\.prePromoTicketMinor/)
    assert.match(posSource, /cartBreakdown\.preDiscountAddOnMinor/)
    assert.match(posSource, /cartBreakdown\.promoMinor/)
    assert.match(posSource, /consume_booking_promo_voucher/)
    assert.match(posSource, /checkoutBusyRef/)

    // Stale promo_discount_minor after Modify reset price_minor === final_price_minor must read as 0.
    assert.equal(
      activeBookingPromoDiscountMinor({
        promo_voucher_id: 'v1',
        promo_discount_minor: 5000,
        price_minor: 40000,
        final_price_minor: 40000,
      }),
      0,
    )
  })
})
