import { productSizePriceMinor } from './productSizes.js'
import { filterPosBayCatalog, filterPosDetailingCatalog, serviceKindFromPayCategory } from './serviceKinds.js'

/**
 * Cart line for a queue→POS handoff.
 * Never use the handoff row id as service_id (complete_pos_sale would FK-fail or stamp wrong loyalty).
 */

/** RPC complete_pos_sale only accepts product | service. */
export function normalizePosLineItemType(itemType) {
  const t = String(itemType || '').toLowerCase()
  if (t === 'product') return 'product'
  // package / detailing / service / unknown catalog kinds → service row with service_id
  return 'service'
}

export function isPosServiceLine(line) {
  return normalizePosLineItemType(line?.item_type) === 'service'
}

/** Catalog card → cart line: RPC-safe item_type + display kind. */
export function buildCatalogCartLine(item = {}) {
  const catalogKind = String(item.catalog_kind || item.item_type || 'service').toLowerCase()
  const item_type = normalizePosLineItemType(
    catalogKind === 'product' ? 'product' : 'service',
  )
  return {
    ...item,
    item_type,
    catalog_kind: catalogKind === 'product' ? 'product' : catalogKind,
  }
}

export function activeBookingPromoDiscountMinor(booking = {}) {
  if (!booking?.promo_voucher_id) return 0
  const promo = Math.max(0, Math.floor(Number(booking.promo_discount_minor) || 0))
  if (!promo) return 0
  const raw = booking.price_minor == null ? null : Math.floor(Number(booking.price_minor))
  const finalPrice = booking.final_price_minor == null ? null : Math.floor(Number(booking.final_price_minor))
  if (Number.isFinite(raw) && Number.isFinite(finalPrice)) {
    return Math.max(0, Math.min(promo, Math.max(0, raw - finalPrice)))
  }
  return promo
}

export function buildHandoffCartLine({ handoff, services = [], amountMinor }) {
  const booking = handoff?.bookings || {}
  const bookingId = booking.id || null
  const serviceId = booking.service_id || null
  const joinedSvc = Array.isArray(booking.services) ? booking.services[0] : booking.services
  const svc = (serviceId ? services.find((s) => s.id === serviceId) : null) || joinedSvc || null
  const amount = Number(
    amountMinor ?? handoff?.amount_minor ?? booking.final_price_minor ?? booking.price_minor ?? svc?.price_minor ?? 0,
  ) || 0
  return {
    key: `handoff-${handoff.id}-${bookingId || 'solo'}`,
    booking_id: bookingId,
    item_type: 'service',
    catalog_kind: 'service',
    id: serviceId,
    name: svc?.name || booking.service_name || `Queue · ${booking.vehicle_plate || 'ticket'}`,
    quantity: 1,
    unit_price_minor: amount,
    list_price_minor: amount,
    price_minor: amount,
    promo_discount_minor: activeBookingPromoDiscountMinor(booking),
    missing_service: !serviceId,
    from_handoff: true,
    pay_category: svc?.pay_category || booking.service_pay_category || null,
  }
}

/** Merch/addons stay on the open queue ticket. A walk-in service starts a new sale. */
export function keepQueueHandoffWhenAdding(item) {
  return normalizePosLineItemType(item?.item_type) === 'product'
}

/**
 * Branch Admin counter: locked queue ticket lines + product add-ons only.
 * Strips walk-in bay/detailing services and clears crafted ad-hoc discounts.
 */
export function sanitizeBranchAdminCart(cart = []) {
  return (cart || [])
    .filter((line) => {
      if (line?.from_handoff) return true
      return normalizePosLineItemType(line?.item_type) === 'product'
    })
    .map((line) => {
      if (!line?.adhoc_discount_applied) return line
      const list = Math.max(0, Math.floor(Number(line.list_price_minor ?? line.unit_price_minor) || 0))
      return {
        ...line,
        unit_price_minor: list,
        price_minor: list,
        adhoc_discount_applied: false,
        adhoc_discount_reason: undefined,
      }
    })
}

/** Client gate matching RPC assert_branch_admin_pos_cart. */
export function assertBranchAdminCart(cart = [], { isBranchAdmin = false } = {}) {
  if (!isBranchAdmin) return { ok: true }
  for (const line of cart || []) {
    if (line?.from_handoff) continue
    if (normalizePosLineItemType(line?.item_type) !== 'product') {
      return {
        ok: false,
        error: 'Branch Admin sells merch and coffee only. Open a waiting ticket for bay jobs.',
      }
    }
    if (line?.adhoc_discount_applied) {
      return { ok: false, error: 'Branch Admin cannot discount POS sales.' }
    }
  }
  return { ok: true }
}

/** complete_pos_sale CHECKs service lines must have service_id. */
export function posCartBlocksCheckout(cart = []) {
  return (cart || []).some(
    (line) =>
      isPosServiceLine(line) && (Boolean(line.missing_service) || !line.id),
  )
}

/** Cash can only settle an order when a valid amount covers the total (₱0 due needs no cash input). */
export function cashTenderCoversTotal(paymentMethod, tenderedMinor, totalMinor) {
  if (typeof totalMinor === 'number' && Number.isFinite(totalMinor) && totalMinor <= 0) return true
  return paymentMethod !== 'cash' || (
    Number.isSafeInteger(tenderedMinor) && tenderedMinor >= 0 && tenderedMinor >= totalMinor
  )
}

/**
 * One ticket, two tenders: cash and GCash only. Both must be used and they must
 * add up to the ticket. Card, debit, and bank transfer stay one method for the whole ticket.
 */
export function splitCashGcash({ totalMinor = 0, cashMinor = 0, gcashMinor = 0 } = {}) {
  const total = Math.round(Number(totalMinor) || 0)
  const cash = Math.round(Number(cashMinor) || 0)
  const gcash = Math.round(Number(gcashMinor) || 0)
  if (!Number.isFinite(total) || total <= 0) return { ok: false, error: 'Add an item before splitting the payment.' }
  if (cash < 0 || gcash < 0 || !Number.isFinite(cash) || !Number.isFinite(gcash)) {
    return { ok: false, error: 'Enter the cash amount and the GCash amount.' }
  }
  if (cash === 0 || gcash === 0) return { ok: false, error: 'Use one payment method when the other amount is zero.' }
  if (cash + gcash !== total) return { ok: false, error: 'Cash and GCash must add up to the ticket.' }
  return { ok: true, paymentMethod: 'split', cashMinor: cash, gcashMinor: gcash }
}

/** Queue handoff wash/detailing lines stay locked — TL edits the booking. */
export function canRemovePosCartLine(line) {
  return !(line?.from_handoff)
}

/** Drop a queue ticket's locked lines; merch and walk-in lines stay. */
export function detachHandoffFromCart(cart = []) {
  return (cart || []).filter((line) => canRemovePosCartLine(line))
}

/**
 * Open a queue ticket: its lines replace any previous ticket or walk-in service,
 * while merch already rung up rides along on the same sale.
 */
export function openHandoffInCart(cart = [], handoffLines = []) {
  const addOns = (cart || []).filter(
    (line) => canRemovePosCartLine(line) && normalizePosLineItemType(line.item_type) === 'product',
  )
  return [...(handoffLines || []), ...addOns]
}

/** Order-summary split: locked ticket lines vs add-ons, plus what was taken off. */
export function summarizePosCart(cart = []) {
  const out = { ticketMinor: 0, addOnMinor: 0, discountMinor: 0, memberMinor: 0, ticketCount: 0, addOnCount: 0, totalMinor: 0 }
  for (const line of cart || []) {
    const qty = Math.max(1, Number(line.quantity) || 1)
    const unit = Math.max(0, Math.floor(Number(line.unit_price_minor) || 0))
    const list = Math.max(0, Math.floor(Number(line.list_price_minor ?? unit) || 0))
    const lineWalkInPromo = !line.from_handoff ? Math.max(0, Math.floor(Number(line.promo_discount_minor) || 0)) : 0
    const saved = Math.max(0, Math.max(0, list - unit) * qty - lineWalkInPromo)
    if (line.from_handoff) {
      out.ticketMinor += unit * qty
      out.ticketCount += qty
    } else {
      out.addOnMinor += unit * qty
      out.addOnCount += qty
    }
    if (line.adhoc_discount_applied) out.discountMinor += saved
    else if (line.membership_discount_applied || line.is_membership_included) out.memberMinor += saved
  }
  out.totalMinor = out.ticketMinor + out.addOnMinor
  return out
}

/** True when a POS cart/catalog line is a detailing service (1 selection per job). */
export function isDetailingPosLine(line = {}) {
  if (!line) return false
  if (normalizePosLineItemType(line.item_type) !== 'service') return false
  if (String(line.catalog_kind || '').trim().toLowerCase() === 'detailing') return true
  if (serviceKindFromPayCategory(line.pay_category) === 'detailing') return true
  const slug = String(line.slug || '').trim().toLowerCase()
  if (
    slug.includes('ceramic') ||
    slug.includes('ppf') ||
    slug.includes('paint-maintenance') ||
    slug.includes('nano-ceramic')
  ) {
    return true
  }
  return false
}

/**
 * Add a catalog line to the POS cart.
 * Detailing services (e.g. Ceramic Coating) are strictly single-select per job:
 * clicking the same detailing service again (any size) is rejected instead of incrementing quantity.
 */
export function addLineToPosCart(cart = [], pricedLine = {}) {
  const current = Array.isArray(cart) ? cart : []
  if (isDetailingPosLine(pricedLine) && !pricedLine.is_loyalty_award && !pricedLine.is_birthday_award) {
    const duplicate = current.find(
      (line) =>
        isDetailingPosLine(line) &&
        ((pricedLine.id && line.id === pricedLine.id) || line.key === pricedLine.key),
    )
    if (duplicate) {
      return {
        ok: false,
        duplicate: true,
        cart: current,
        error: `${pricedLine.name || 'This detailing service'} is already selected on this job (one per detailing service).`,
      }
    }
    return {
      ok: true,
      duplicate: false,
      cart: [...current, { ...pricedLine, quantity: 1 }],
    }
  }
  const existing = current.find((line) => line.key === pricedLine.key)
  if (existing) {
    return {
      ok: true,
      duplicate: false,
      cart: current.map((line) => {
        if (line.key !== pricedLine.key) return line
        const baseLine = clearLineWalkInPromo(line)
        return {
          ...baseLine,
          quantity: Math.min(POS_MAX_LINE_QUANTITY, Math.max(1, Number(baseLine.quantity) || 1) + 1),
        }
      }),
    }
  }
  return { ok: true, duplicate: false, cart: [...current, pricedLine] }
}

/** Pre-promo unit list price for display so itemized rows sum to pre-discount Subtotal. */
export function displayPosLineListMinor(line = {}) {
  const list = Math.max(0, Math.floor(Number(line?.list_price_minor ?? line?.unit_price_minor) || 0))
  if (!line?.from_handoff) return list
  return list + Math.max(0, Math.floor(Number(line?.promo_discount_minor) || 0))
}

/** Order breakdown where Subtotal - Discount - Membership - Promo = Total Due. */
export function summarizePosBreakdown(cart = [], { booking = null } = {}) {
  const summary = summarizePosCart(cart)
  const cartPromo = (cart || []).reduce(
    (sum, line) =>
      sum +
      Math.max(0, Math.floor(Number(line?.promo_discount_minor) || 0)) *
        (line?.from_handoff ? Math.max(1, Number(line?.quantity) || 1) : 1),
    0,
  )
  const promoMinor = cartPromo > 0 ? cartPromo : activeBookingPromoDiscountMinor(booking)
  const walkInPromoMinor = (cart || []).reduce(
    (sum, line) => sum + (!line?.from_handoff ? Math.max(0, Math.floor(Number(line?.promo_discount_minor) || 0)) : 0),
    0,
  )
  const handoffPromoMinor = Math.max(0, promoMinor - walkInPromoMinor)
  return {
    ...summary,
    promoMinor,
    subtotalMinor: summary.totalMinor + summary.discountMinor + summary.memberMinor + promoMinor,
    prePromoTicketMinor: summary.ticketMinor + handoffPromoMinor,
    preDiscountAddOnMinor: summary.addOnMinor + summary.discountMinor + summary.memberMinor + walkInPromoMinor,
  }
}

function isWalkInVoucherEligibleLine(line, eligibleIds) {
  if (line.from_handoff || normalizePosLineItemType(line.item_type) !== 'service') return false
  if (line.is_loyalty_award || line.is_birthday_award || line.is_membership_included) return false
  if (eligibleIds && line.id && !eligibleIds.has(line.id)) return false
  const qty = Math.max(1, Number(line.quantity) || 1)
  return Math.max(0, Math.floor(Number(line.unit_price_minor) || 0)) * qty > 0
}

function discountLineForVoucher(line, share, meta) {
  const qty = Math.max(1, Number(line.quantity) || 1)
  const baseUnit = Math.max(0, Math.floor(Number(line.unit_price_minor) || 0))
  const lineTotal = baseUnit * qty
  const newUnit = Math.max(0, Math.floor((lineTotal - share) / qty))
  return {
    ...line,
    list_price_minor: Math.max(Math.floor(Number(line.list_price_minor ?? baseUnit) || 0), 0),
    pre_promo_unit_price_minor: baseUnit,
    unit_price_minor: newUnit,
    price_minor: newUnit,
    promo_voucher_id: meta.voucherId,
    promo_voucher_code: meta.code,
    promo_voucher_title: meta.title,
    promo_discount_minor: Math.max(0, lineTotal - newUnit * qty),
  }
}

function clearLineWalkInPromo(line) {
  if (!line || line.from_handoff || !line.promo_voucher_code) return line
  const restored = Math.max(
    0,
    Math.floor(Number(line.pre_promo_unit_price_minor ?? line.list_price_minor ?? line.unit_price_minor) || 0),
  )
  return {
    ...line,
    unit_price_minor: restored,
    price_minor: restored,
    pre_promo_unit_price_minor: undefined,
    promo_voucher_id: undefined,
    promo_voucher_code: undefined,
    promo_voucher_title: undefined,
    promo_discount_minor: 0,
  }
}

function resolveWalkInVoucherTargetOff(pool, voucher = {}) {
  const kind = String(voucher?.discount_kind || '').trim().toLowerCase()
  if (kind === 'free') return pool
  if (kind === 'fixed' || kind === 'amount') {
    return Math.min(pool, Math.max(0, Math.floor(Number(voucher?.discount_amount_minor) || 0)))
  }
  if (kind === 'percent') {
    const pct = Math.max(0, Math.min(100, Number(voucher?.discount_percent) || 0))
    return Math.min(pool, Math.max(0, Math.round(pool * (pct / 100))))
  }
  return Math.min(pool, Math.max(0, Math.floor(Number(voucher?.discount_minor) || 0)))
}

/** Apply a server-validated promo voucher discount to eligible walk-in POS cart lines. */
export function applyPosPromoVoucherToCart(cart = [], voucher = {}) {
  const lines = Array.isArray(cart) ? cart : []
  const code = String(voucher?.code || '').trim().toUpperCase()
  if (!code) {
    return { ok: false, error: 'Voucher discount amount is zero.', cart: lines }
  }
  const eligibleIds = Array.isArray(voucher?.eligible_service_ids) && voucher.eligible_service_ids.length
    ? new Set(voucher.eligible_service_ids)
    : null

  const clean = clearPosPromoVoucherFromCart(lines)
  const eligibleIndexes = clean.reduce((acc, line, idx) => (isWalkInVoucherEligibleLine(line, eligibleIds) ? [...acc, idx] : acc), [])
  const pool = eligibleIndexes.reduce(
    (sum, idx) => sum + Math.max(0, Math.floor(Number(clean[idx].unit_price_minor) || 0)) * Math.max(1, Number(clean[idx].quantity) || 1),
    0,
  )
  if (!eligibleIndexes.length || pool <= 0) {
    return { ok: false, error: 'No eligible service lines in the order for this voucher.', cart: lines }
  }

  const targetOff = resolveWalkInVoucherTargetOff(pool, voucher)
  if (targetOff <= 0) {
    return { ok: false, error: 'Voucher discount amount is zero.', cart: lines }
  }
  const meta = { voucherId: voucher?.voucher_id || voucher?.id || null, code, title: voucher?.title || '' }
  let remaining = targetOff
  const next = clean.map((line, idx) => {
    const pos = eligibleIndexes.indexOf(idx)
    if (pos === -1) return line
    const lineTotal = Math.max(0, Math.floor(Number(line.unit_price_minor) || 0)) * Math.max(1, Number(line.quantity) || 1)
    const share = pos === eligibleIndexes.length - 1
      ? Math.min(remaining, lineTotal)
      : Math.min(remaining, Math.round((lineTotal / pool) * targetOff))
    remaining -= share
    return discountLineForVoucher(line, share, meta)
  })

  const appliedMinor = next.reduce((sum, l) => sum + Math.max(0, Math.floor(Number(l.promo_discount_minor) || 0)), 0)
  return {
    ok: appliedMinor > 0,
    cart: next,
    appliedMinor,
    error: appliedMinor > 0 ? '' : 'Voucher did not reduce the order total.',
  }
}

/** Clear any walk-in POS promo voucher preview from cart lines (handoff vouchers live on bookings). */
export function clearPosPromoVoucherFromCart(cart = []) {
  return (cart || []).map((line) => clearLineWalkInPromo(line))
}

export function removePosCartLine(cart = [], lineKey) {
  const target = (cart || []).find((x) => x.key === lineKey)
  if (target && !canRemovePosCartLine(target)) return [...(cart || [])]
  return (cart || []).filter((x) => x.key !== lineKey)
}

/** Cashier-facing quantity cap — a counter mis-tap should not ring up 500 coffees. */
export const POS_MAX_LINE_QUANTITY = 99

/** Queue handoff lines and single-select detailing services keep qty = 1. */
export function canChangePosCartLineQuantity(line) {
  return canRemovePosCartLine(line) && !isDetailingPosLine(line)
}

/**
 * Set one line's quantity from the order panel steppers.
 * Dropping to zero removes the line; handoff lines are left alone; detailing lines cap at 1.
 */
export function setPosCartLineQuantity(cart = [], lineKey, nextQuantity) {
  const target = (cart || []).find((x) => x.key === lineKey)
  if (!target) return [...(cart || [])]
  const wanted = Math.floor(Number(nextQuantity))
  if (!Number.isFinite(wanted) || wanted <= 0) return removePosCartLine(cart, lineKey)
  if (!canChangePosCartLineQuantity(target)) return [...(cart || [])]
  const qty = Math.min(POS_MAX_LINE_QUANTITY, wanted)
  return (cart || []).map((line) => {
    if (line.key !== lineKey) return line
    const baseLine = clearLineWalkInPromo(line)
    return { ...baseLine, quantity: qty }
  })
}

/** Stepper helper — step is +1 / -1 from the order panel. */
export function stepPosCartLineQuantity(cart = [], lineKey, step) {
  const target = (cart || []).find((x) => x.key === lineKey)
  if (!target) return [...(cart || [])]
  return setPosCartLineQuantity(cart, lineKey, Number(target.quantity || 0) + Number(step || 0))
}

/**
 * Ad-hoc ticket discount (not membership). Requires reason; returns new cart + audit meta.
 * percent: 1–100 off non-handoff priced lines, or amountMinor flat off distributed.
 */
export function applyAdHocDiscount(cart = [], { percent = 0, amountMinor = 0, reason = '' } = {}) {
  const why = String(reason || '').trim()
  if (why.length < 3) {
    return { ok: false, error: 'Discount needs a reason (3+ characters)', cart: cart || [] }
  }
  const pct = Math.max(0, Math.min(100, Number(percent) || 0))
  const flat = Math.max(0, Math.floor(Number(amountMinor) || 0))
  if (!pct && !flat) {
    return { ok: false, error: 'Enter a discount percent or amount', cart: cart || [] }
  }
  let next = clearPosPromoVoucherFromCart(cart || []).map((line) => ({ ...line }))
  let discountedMinor = 0
  if (pct > 0) {
    next = next.map((line) => {
      if (line.from_handoff || line.is_loyalty_award || line.is_birthday_award || line.is_membership_included || line.referral_reward_id) {
        return line
      }
      const list = Math.max(Math.floor(Number(line.list_price_minor ?? line.unit_price_minor) || 0), 0)
      const unit = Math.max(0, Math.round(list * (1 - pct / 100)))
      discountedMinor += (list - unit) * Math.max(1, Number(line.quantity) || 1)
      return {
        ...line,
        list_price_minor: list,
        unit_price_minor: unit,
        price_minor: unit,
        adhoc_discount_applied: unit !== list,
        adhoc_discount_reason: why,
      }
    })
  } else {
    const eligible = next.filter(
      (line) =>
        !line.from_handoff &&
        !line.is_loyalty_award &&
        !line.is_birthday_award &&
        !line.is_membership_included &&
        !line.referral_reward_id,
    )
    const pool = eligible.reduce(
      (sum, line) =>
        sum + Math.max(Math.floor(Number(line.unit_price_minor) || 0), 0) * Math.max(1, Number(line.quantity) || 1),
      0,
    )
    if (pool <= 0) {
      return { ok: false, error: 'No eligible lines for a flat discount', cart: cart || [] }
    }
    const take = Math.min(flat, pool)
    discountedMinor = take
    let remaining = take
    next = next.map((line) => {
      if (
        line.from_handoff ||
        line.is_loyalty_award ||
        line.is_birthday_award ||
        line.is_membership_included ||
        line.referral_reward_id
      ) {
        return line
      }
      const qty = Math.max(1, Number(line.quantity) || 1)
      const list = Math.max(Math.floor(Number(line.list_price_minor ?? line.unit_price_minor) || 0), 0)
      const lineTotal = list * qty
      const share = remaining > 0 ? Math.min(remaining, Math.round((lineTotal / pool) * take)) : 0
      remaining -= share
      const unit = Math.max(0, Math.floor((lineTotal - share) / qty))
      return {
        ...line,
        list_price_minor: list,
        unit_price_minor: unit,
        price_minor: unit,
        adhoc_discount_applied: unit !== list,
        adhoc_discount_reason: why,
      }
    })
  }
  return {
    ok: true,
    cart: next,
    audit: {
      reason: why,
      percent: pct || null,
      amount_minor: flat || discountedMinor,
      discounted_minor: discountedMinor,
    },
  }
}

/**
 * Cash advance branch filter for Payroll inbox + POS daily-close load.
 * Empty payload.branch is out (fail-closed).
 */
export function cashAdvanceInBranchScope(row, { branch, posBranch, branchScopeList } = {}) {
  if ((row?.ops_forms?.kind || row?.kind) !== 'cash_advance') return false
  const target = String(branch || posBranch || '').trim()
  const subBranch = String(row?.payload?.branch || '').trim()
  if (!subBranch || !target || subBranch !== target) return false
  if (branchScopeList === null) return true
  return Array.isArray(branchScopeList) && branchScopeList.includes(subBranch)
}

function normalizeName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

/** Case-insensitive name match against membership included_services list. */
export function serviceMatchesIncluded(serviceName, includedServices = []) {
  const target = normalizeName(serviceName)
  if (!target) return false
  return (includedServices || []).some((entry) => normalizeName(entry) === target)
}

/**
 * Apply membership discount / included services to one cart line.
 * Handoff + loyalty-award lines keep their prices (floor already priced / free gift).
 */
export function resolveMembershipUnitPrice({
  itemType,
  serviceName,
  listPriceMinor,
  isLoyaltyAward = false,
  fromHandoff = false,
  membershipsEnabled = true,
  discountPercent = 0,
  includedServices = [],
} = {}) {
  const list = Math.max(Math.floor(Number(listPriceMinor) || 0), 0)
  if (normalizePosLineItemType(itemType) !== 'service' || isLoyaltyAward) {
    return {
      unit_price_minor: isLoyaltyAward ? 0 : list,
      is_membership_included: false,
      membership_discount_applied: false,
    }
  }
  if (fromHandoff || !membershipsEnabled) {
    return {
      unit_price_minor: list,
      is_membership_included: false,
      membership_discount_applied: false,
    }
  }

  if (serviceMatchesIncluded(serviceName, includedServices)) {
    return {
      unit_price_minor: 0,
      is_membership_included: true,
      membership_discount_applied: false,
    }
  }

  const pct = Number(discountPercent)
  if (!Number.isFinite(pct) || pct <= 0) {
    return {
      unit_price_minor: list,
      is_membership_included: false,
      membership_discount_applied: false,
    }
  }
  const clamped = Math.min(Math.max(pct, 0), 100)
  const unit = Math.max(Math.floor(list * (1 - clamped / 100)), 0)
  return {
    unit_price_minor: unit,
    is_membership_included: false,
    membership_discount_applied: unit !== list,
  }
}

/** Reprice catalog cart lines for the active membership (pure). */
export function priceCartForMembership(cart = [], membershipContext = {}) {
  const {
    membershipsEnabled = true,
    discountPercent = 0,
    includedServices = [],
  } = membershipContext

  return (cart || []).map((raw) => {
    const line = buildCatalogCartLine(raw)
    const list = Math.max(
      Math.floor(Number(line.list_price_minor ?? line.price_minor ?? line.unit_price_minor) || 0),
      0,
    )
    const priced = resolveMembershipUnitPrice({
      itemType: line.item_type,
      serviceName: line.name,
      listPriceMinor: list,
      isLoyaltyAward: Boolean(line.is_loyalty_award),
      fromHandoff: Boolean(line.from_handoff),
      membershipsEnabled,
      discountPercent,
      includedServices,
    })
    // Repricing (customer linked/unlinked) drops a refer-a-friend reward; staff re-apply it.
    return {
      ...line,
      referral_reward_id: undefined,
      list_price_minor: list,
      unit_price_minor: priced.unit_price_minor,
      price_minor: priced.unit_price_minor,
      is_membership_included: priced.is_membership_included,
      membership_discount_applied: priced.membership_discount_applied,
      ...(line.referral_reward_id ? { adhoc_discount_applied: false, adhoc_discount_reason: '' } : {}),
    }
  })
}

export const REFERRAL_DISCOUNT_REASON = 'Refer-a-friend reward'

/** Centavos off one unit: amount_off is capped at the price; percent_off rounds. */
export function referralRewardMinor(unitMinor, settings = {}) {
  const unit = Math.max(Math.floor(Number(unitMinor) || 0), 0)
  const value = Math.max(Math.floor(Number(settings.reward_value) || 0), 0)
  if (!unit || !value) return 0
  if (settings.reward_kind === 'percent_off') return Math.min(unit, Math.round((unit * Math.min(value, 100)) / 100))
  return Math.min(unit, value)
}

/**
 * Lines a refer-a-friend reward may go on: a catalog service flagged
 * referral_eligible (detailing and up, never carwash), quantity 1, not already
 * free or discounted. Queue/board tickets (from_handoff) keep their floor amount
 * — crew pay is computed from it — so they are excluded until Kirk decides.
 */
export function referralRewardLineError(line = {}, eligibleServiceIds = new Set()) {
  if (normalizePosLineItemType(line.item_type) !== 'service' || !line.id) return 'Rewards go on a service, not merch.'
  if (!eligibleServiceIds.has(line.id)) return 'Refer-a-friend rewards are for detailing and up, not carwash.'
  if (line.from_handoff) return 'Rewards can’t go on a queue ticket yet. Ring the service up from the catalog.'
  if (line.is_loyalty_award || line.is_birthday_award || line.is_membership_included) return 'This line is already free.'
  if (line.adhoc_discount_applied) return 'This line already has a discount.'
  if (Math.max(1, Number(line.quantity) || 1) !== 1) return 'Set the quantity to 1 to use the reward.'
  return ''
}

/** Apply one reward to one line. One reward per sale. → { ok, cart, error } */
export function applyReferralRewardToCart(cart = [], lineKey, { reward, settings, eligibleServiceIds } = {}) {
  const lines = cart || []
  if (!reward?.id) return { ok: false, error: 'No refer-a-friend reward to use.', cart: lines }
  if (lines.some((l) => l.referral_reward_id)) return { ok: false, error: 'One refer-a-friend reward per sale.', cart: lines }
  const target = lines.find((l) => l.key === lineKey)
  if (!target) return { ok: false, error: 'Line not found.', cart: lines }
  const why = referralRewardLineError(target, eligibleServiceIds || new Set())
  if (why) return { ok: false, error: why, cart: lines }
  const unit = Math.max(Math.floor(Number(target.unit_price_minor) || 0), 0)
  const off = referralRewardMinor(unit, settings)
  if (!off) return { ok: false, error: 'The reward value isn’t set yet.', cart: lines }
  const next = lines.map((l) =>
    l.key === lineKey
      ? {
          ...l,
          list_price_minor: Math.max(Math.floor(Number(l.list_price_minor ?? unit) || 0), 0),
          unit_price_minor: unit - off,
          price_minor: unit - off,
          adhoc_discount_applied: true,
          adhoc_discount_reason: REFERRAL_DISCOUNT_REASON,
          referral_reward_id: reward.id,
        }
      : l,
  )
  return { ok: true, cart: next, offMinor: off }
}

/** Remove the reward from whichever line carries it (back to its pre-reward price). */
export function removeReferralRewardFromCart(cart = [], membershipContext) {
  return priceCartForMembership(cart, membershipContext)
}

/** True when payment_method is in the configured POS list.
 * Empty config falls back to cash, GCash, credit, debit, and bank transfer — never open-ended.
 */
export function isAllowedPosPaymentMethod(method, paymentMethods = []) {
  const key = String(method || '').trim().toLowerCase()
  if (!key) return false
  const list = Array.isArray(paymentMethods) ? paymentMethods : []
  const effective = list.length
    ? list
    : [
        { value: 'cash' },
        { value: 'gcash' },
        { value: 'card' },
        { value: 'debit' },
        { value: 'bank' },
      ]
  return effective.some((m) => String(m?.value || m || '').trim().toLowerCase() === key)
}

export const POS_PAYMENT_REF_MIN = 4
export const POS_CART_DRAFT_KEY = 'hakum.pos.draft'

/** Loyalty free line: linked customer + at least one earned milestone + one award per sale. */
export function canRedeemLoyaltyAward({ customerId, stamps = 0, milestones = [], cart = [] } = {}) {
  if (!String(customerId || '').trim()) return false
  if ((cart || []).some((line) => line.is_loyalty_award && !line.is_birthday_award)) return false
  const earned = (milestones || []).filter(
    (m) => m?.is_active !== false && Number(stamps) >= Number(m.threshold_points),
  )
  return earned.length > 0
}

export function paymentRefRequired(method) {
  const key = String(method || '').trim().toLowerCase()
  return key !== 'cash' && key !== '' 
}

export function isValidPaymentRef(method, ref) {
  if (!paymentRefRequired(method)) return true
  return String(ref || '').trim().length >= POS_PAYMENT_REF_MIN
}

export function resolveCatalogListMinor(line = {}, { services = [], products = [] } = {}) {
  if (line.from_handoff) {
    return Math.max(Math.floor(Number(line.list_price_minor ?? line.unit_price_minor) || 0), 0)
  }
  const kind = normalizePosLineItemType(line.item_type)
  if (kind === 'product') {
    const product = (products || []).find((p) => p.id === line.id || p.id === line.product_id)
    const sized = productSizePriceMinor(product, line.size_label)
    if (sized != null) return sized
    return Math.max(Math.floor(Number(product?.price_minor ?? line.list_price_minor ?? line.price_minor) || 0), 0)
  }
  const service = (services || []).find((s) => s.id === line.id || s.id === line.service_id)
  const slug = line.vehicle_size
  if (slug && service?.size_prices?.[slug] != null) {
    return Math.max(Math.floor(Number(service.size_prices[slug]) || 0), 0)
  }
  return Math.max(
    Math.floor(Number(service?.price_minor ?? line.list_price_minor ?? line.price_minor) || 0),
    0,
  )
}

export function validatePosLinePrice(line = {}, catalog = {}) {
  if (line.is_loyalty_award || line.is_birthday_award || line.is_membership_included) {
    if (Math.floor(Number(line.unit_price_minor) || 0) !== 0) {
      return { ok: false, error: 'Award lines must be free' }
    }
    return { ok: true }
  }
  if (line.from_handoff) return { ok: true }
  const list = resolveCatalogListMinor(line, catalog)
  const unit = Math.floor(Number(line.unit_price_minor) || 0)
    if (unit > list) return { ok: false, error: `${line.name || 'Item'} is priced above the catalog` }
  if (
    unit < list &&
    String(line.adhoc_discount_reason || '').trim().length < 3 &&
    !(line.promo_voucher_code && Number(line.promo_discount_minor) > 0) &&
    !line.membership_discount_applied
  ) {
    return { ok: false, error: 'Discount needs a reason (3+ characters)' }
  }
  return { ok: true }
}

/** Counter + RPC share this gate before complete_pos_sale. */
export function validatePosSaleCart(cart = [], opts = {}) {
  const {
    customerId,
    birthdayPerk,
    stamps = 0,
    milestones = [],
    paymentMethod = 'cash',
    paymentRef = '',
    catalog = {},
    isHandoff = false,
  } = opts
  if (!isValidPaymentRef(paymentMethod, paymentRef)) {
    return { ok: false, error: 'Enter the GCash / card reference (4+ characters).' }
  }
  const loyalty = (cart || []).filter((line) => line.is_loyalty_award && !line.is_birthday_award)
  if (loyalty.length > 1) return { ok: false, error: 'One loyalty award per sale' }
  if (loyalty.length && !canRedeemLoyaltyAward({ customerId, stamps, milestones, cart: [] })) {
    return { ok: false, error: 'Link a customer with a redeemable loyalty reward before giving an item away.' }
  }
  const birthday = (cart || []).filter((line) => line.is_birthday_award)
  if (birthday.length > 1) return { ok: false, error: 'One birthday award per sale' }
  if (birthday.length && !birthdayPerk) {
    return { ok: false, error: 'No birthday perk available for this customer.' }
  }
  const seenDetailingIds = new Set()
  for (const line of cart || []) {
    if (!isDetailingPosLine(line) || line.is_loyalty_award || line.is_birthday_award) continue
    if (Math.max(1, Number(line.quantity) || 1) > 1) {
      return { ok: false, error: `${line.name || 'Detailing service'} can only be selected once per job.` }
    }
    if (line.id) {
      if (seenDetailingIds.has(line.id)) {
        return { ok: false, error: `${line.name || 'Detailing service'} can only be selected once per job.` }
      }
      seenDetailingIds.add(line.id)
    }
  }
  if (!isHandoff) {
    for (const line of cart || []) {
      const priced = validatePosLinePrice(line, catalog)
      if (!priced.ok) return priced
    }
  } else {
    for (const line of cart || []) {
      if (line.from_handoff) continue
      const priced = validatePosLinePrice(line, catalog)
      if (!priced.ok) return priced
    }
  }
  return { ok: true }
}

export function serializePosDraft(branch, state = {}) {
  return JSON.stringify({
    branch: String(branch || ''),
    cart: state.cart || [],
    customerId: state.customerId || '',
    linkedCustomer: state.linkedCustomer || null,
    activeHandoff: state.activeHandoff || null,
    paymentMethod: state.paymentMethod || 'cash',
    cashTendered: state.cashTendered || '',
    paymentRef: state.paymentRef || '',
    splitOn: Boolean(state.splitOn),
    splitCash: state.splitCash || '',
    splitGcash: state.splitGcash || '',
    discountPercent: state.discountPercent || '',
    discountAmountPesos: state.discountAmountPesos || '',
    discountReason: state.discountReason || '',
  })
}

export function parsePosDraft(raw, branch) {
  if (!raw) return null
  try {
    const draft = JSON.parse(raw)
    if (!draft || String(draft.branch || '') !== String(branch || '')) return null
    if (!Array.isArray(draft.cart)) return null
    return draft
  } catch {
    return null
  }
}

export function readPosDraft(branch) {
  if (typeof sessionStorage === 'undefined') return null
  try {
    return parsePosDraft(sessionStorage.getItem(POS_CART_DRAFT_KEY), branch)
  } catch {
    return null
  }
}

export function writePosDraft(branch, state) {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.setItem(POS_CART_DRAFT_KEY, serializePosDraft(branch, state))
  } catch {
    /* quota / private mode */
  }
}

export function clearPosDraft() {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.removeItem(POS_CART_DRAFT_KEY)
  } catch {
    /* */
  }
}

/** Build complete_pos_sale payload — keep queue handoffs linked to booking completion. */
export function buildPosSalePayload({
  branch,
  customerId,
  paymentMethod,
  cart,
  activeHandoff,
  notes,
  paymentRef,
  discountReason,
  discountMinor,
  cashMinor,
  gcashMinor,
}) {
  const note = typeof notes === 'string' ? notes.trim() : ''
  const reason = typeof discountReason === 'string' ? discountReason.trim() : ''
  const ref = typeof paymentRef === 'string' ? paymentRef.trim() : ''
  const split = String(paymentMethod || '').trim().toLowerCase() === 'split'
  return {
    branch,
    customer_id: customerId || activeHandoff?.bookings?.customer_id || null,
    booking_id: activeHandoff?.booking_id || null,
    pos_handoff_id: activeHandoff?.id || null,
    payment_method: split ? 'split' : paymentMethod,
    cash_minor: split ? Math.round(Number(cashMinor) || 0) : null,
    gcash_minor: split ? Math.round(Number(gcashMinor) || 0) : null,
    payment_ref: paymentRefRequired(split ? 'split' : paymentMethod) ? ref || null : null,
    discount_reason: reason || null,
    discount_minor: Math.max(Math.floor(Number(discountMinor) || 0), 0),
    status: 'paid',
    notes: note || null,
    lines: (cart || []).map((line) => {
      const item_type = normalizePosLineItemType(line.item_type)
      return {
        item_type,
        // null when handoff has no booking.service_id — never pass a non-service uuid
        service_id: item_type === 'service' && line.id ? line.id : null,
        product_id: item_type === 'product' && line.id ? line.id : null,
        name: line.size_label && !String(line.name || '').includes(line.size_label)
          ? `${line.name} (${line.size_label})`
          : line.name,
        quantity: line.quantity,
        unit_price_minor:
          line.is_loyalty_award || line.is_birthday_award || line.is_membership_included ? 0 : line.unit_price_minor,
        is_loyalty_award: Boolean(line.is_loyalty_award || line.is_birthday_award),
        is_birthday_award: Boolean(line.is_birthday_award),
        is_membership_included: Boolean(line.is_membership_included),
        vehicle_size: line.vehicle_size || null,
        size_label: line.size_label || null,
      }
    }),
  }
}

/** Ceramic/payroll/report drafts — do not inflate Bacoor close until paid. */
export function expenseCountsOnDailyClose(row = {}) {
  const status = String(row?.status || 'draft').toLowerCase()
  if (status === 'void' || status === 'rejected' || status === 'cancelled') return false
  if (status === 'pending_payment' || status === 'pending_approval') return false
  const desc = String(row?.description || '')
  if (/^(ceramic|compensation|payroll|expense_report):/i.test(desc)) {
    return status === 'paid' || status === 'posted'
  }
  return true
}

/** One receipt line per visit-group booking; single tickets stay one line. */
/**
 * Choices for POS Modify. They follow the chosen service's own type, not the first service's, and
 * always include the service already on the ticket.
 */
export function modifyServiceOptions({ services = [], line = null } = {}) {
  const current = (services || []).find((svc) => svc.id === line?.service_id)
  const category = line?.services?.pay_category ?? current?.pay_category
  const options =
    serviceKindFromPayCategory(category) === 'detailing'
      ? filterPosDetailingCatalog(services)
      : filterPosBayCatalog(services)
  return current && !options.some((svc) => svc.id === current.id) ? [current, ...options] : options
}

export function buildVisitHandoffCartLines({ handoff, siblings = [], services = [] }) {
  const rows = (siblings || []).filter((row) => row?.id)
  if (rows.length > 1) {
    return rows.map((booking) =>
      buildHandoffCartLine({
        handoff: { ...handoff, bookings: { ...(handoff?.bookings || {}), ...booking } },
        services,
        amountMinor: booking.final_price_minor ?? booking.price_minor ?? 0,
      }),
    )
  }
  if (rows.length === 1) {
    // Use this line's own price. Using the visit total would hide a service that failed to load.
    const single = rows[0]
    return [
      buildHandoffCartLine({
        handoff: { ...handoff, bookings: { ...(handoff?.bookings || {}), ...single } },
        services,
        amountMinor: single.final_price_minor ?? single.price_minor ?? handoff?.amount_minor ?? 0,
      }),
    ]
  }
  // A visit always has at least its own line, so none means the load was incomplete.
  if (handoff?.bookings?.visit_group_id) return []
  return [buildHandoffCartLine({ handoff, services, amountMinor: handoff?.amount_minor })]
}

/**
 * Prevents POS from charging broken, zero-price (without promo voucher),
 * missing-service, or sum-mismatched queue handoff lines.
 */
export function validateVisitHandoffIntegrity({
  hasVisitGroup = false,
  siblingsError = null,
  lines = [],
  expectedTotalMinor = 0,
  hasPromoVoucher = false,
} = {}) {
  if (siblingsError) {
    return {
      ok: false,
      error: 'Could not load all services for this visit. Reload POS before checkout.',
    }
  }
  const serviceLines = (lines || []).filter((line) => isPosServiceLine(line))
  if (!lines?.length || !serviceLines.length) {
    return {
      ok: false,
      error: hasVisitGroup
        ? 'Could not load all services for this visit. Reload POS before checkout.'
        : 'This queue ticket has no linked service line. Modify or return to queue before charging.',
    }
  }
  if (
    serviceLines.some(
      (line) =>
        Boolean(line?.missing_service) ||
        (Object.hasOwn(line, 'id') && !line.id) ||
        (Object.hasOwn(line, 'service_id') && !line.service_id),
    )
  ) {
    return {
      ok: false,
      error: 'This queue ticket has no linked service. Modify or return to queue before charging.',
    }
  }
  const expected = Math.round(Number(expectedTotalMinor))
  if (!Number.isFinite(expected) || (expected <= 0 && !hasPromoVoucher)) {
    return {
      ok: false,
      error: 'Queue ticket amount is ₱0 without a promo voucher. Modify or return to queue before charging.',
    }
  }
  const linesTotal = serviceLines.reduce(
    (sum, line) => sum + Math.max(0, Math.round(Number(line?.unit_price_minor) || 0)) * Math.max(1, Number(line?.quantity) || 1),
    0,
  )
  if (Math.abs(linesTotal - expected) > 1) {
    return {
      ok: false,
      error: 'Ticket line items do not match the queue handoff total. Modify or return to queue before checkout.',
    }
  }
  return { ok: true }
}
