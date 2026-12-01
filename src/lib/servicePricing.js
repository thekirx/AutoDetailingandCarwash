/**
 * Car-size pricing: Small / Medium / Large / Extra Large.
 * services.price_minor remains the Medium (compat) catalog price.
 */

export const PRICING_SIZE_SLUGS = ['small', 'medium', 'large', 'extra_large']

export const PRICING_SIZES = [
  { slug: 'small', label: 'Small', short: 'S' },
  { slug: 'medium', label: 'Medium', short: 'M' },
  { slug: 'large', label: 'Large', short: 'L' },
  { slug: 'extra_large', label: 'Extra Large', short: 'XL' },
]

/**
 * Detailing matrix ratios (Medium = catalog). Used to seed bay services/packages
 * and to prefill create forms so all four tiers stay filled.
 */
export const SIZE_PRICE_MULTIPLIERS = Object.freeze({
  small: 0.85,
  medium: 1,
  large: 1.2,
  extra_large: 1.4,
})

/** Pesos strings for the create/edit size matrix from a Medium catalog price. */
export function suggestSizedPricePesos(mediumPesos) {
  const mid = Number(mediumPesos)
  if (!Number.isFinite(mid) || mid < 0) return emptySizePriceForm('')
  const out = emptySizePriceForm('')
  for (const slug of PRICING_SIZE_SLUGS) {
    const n = Math.round(mid * SIZE_PRICE_MULTIPLIERS[slug] * 100) / 100
    out[slug] = String(n)
  }
  return out
}

/** Integer minor units for all four sizes from Medium minor (same ratios as detailing). */
export function sizedPriceMinorFromMedium(mediumMinor) {
  const mid = Math.max(0, Math.round(Number(mediumMinor) || 0))
  const out = {}
  for (const slug of PRICING_SIZE_SLUGS) {
    out[slug] = Math.round(mid * SIZE_PRICE_MULTIPLIERS[slug])
  }
  out.medium = mid
  return out
}

/** Map legacy body-style slugs → pricing tier for price lookup. */
const LEGACY_TO_PRICING = {
  sedan: 'small',
  motorcycle: 'small',
  pickup: 'large',
  van: 'extra_large',
  suv: 'large',
  other: 'medium',
}

export function normalizePricingSize(sizeSlug) {
  const raw = String(sizeSlug || '').trim().toLowerCase().replace(/\s+/g, '_')
  if (PRICING_SIZE_SLUGS.includes(raw)) return raw
  if (LEGACY_TO_PRICING[raw]) return LEGACY_TO_PRICING[raw]
  return 'medium'
}

/** Attach nested service_size_prices rows as { small: n, … }. */
export function sizePricesMap(service) {
  if (!service) return {}
  if (service.size_prices && !Array.isArray(service.size_prices) && typeof service.size_prices === 'object') {
    return service.size_prices
  }
  const rows = service.service_size_prices || service.size_price_rows || []
  const out = {}
  for (const row of rows) {
    if (row?.size_slug != null && row.price_minor != null) {
      out[row.size_slug] = Number(row.price_minor) || 0
    }
  }
  return out
}

export function resolveServicePriceMinor(service, sizeSlug) {
  const map = sizePricesMap(service)
  const hasSized = Object.keys(map).length > 0
  if (!hasSized) return Number(service?.price_minor) || 0
  const slug = normalizePricingSize(sizeSlug)
  if (map[slug] != null && Number.isFinite(Number(map[slug]))) return Number(map[slug])
  if (map.medium != null && Number.isFinite(Number(map.medium))) return Number(map.medium)
  const first = PRICING_SIZE_SLUGS.map((s) => map[s]).find((n) => n != null && Number.isFinite(Number(n)))
  if (first != null) return Number(first)
  return Number(service?.price_minor) || 0
}

/**
 * Price for each service on a visit, in centavos. Each keeps its own price. If staff
 * changed the visit total, it is shared in proportion and still adds up exactly.
 */
export function splitVisitTotalMinor(prices = [], totalMinor = null) {
  const own = prices.map((price) => Math.max(0, Math.round(Number(price) || 0)))
  const sum = own.reduce((total, price) => total + price, 0)
  if (!(Number.isFinite(totalMinor) && totalMinor > 0) || totalMinor === sum) return own
  const weights = sum > 0 ? own : own.map(() => 1)
  const weightSum = sum || own.length
  let left = totalMinor
  return weights.map((weight, i) => {
    const share = i === weights.length - 1 ? left : Math.floor((totalMinor * weight) / weightSum)
    left -= share
    return share
  })
}

/** True when catalog row has optional per-size prices (not flat-only). */
export function serviceHasSizePricing(service) {
  const map = sizePricesMap(service)
  const vals = Object.values(map).map(Number).filter((n) => Number.isFinite(n))
  return vals.length > 0
}

/** Sizes that have an explicit price for this service (for multi-select / POS pickers). */
export function availablePricingSizes(service) {
  const map = sizePricesMap(service)
  return PRICING_SIZES.filter((sz) => map[sz.slug] != null && Number.isFinite(Number(map[sz.slug])))
}

/** Compact display e.g. "₱500–₱900" or single price if flat. */
export function formatSizePriceRange(service, formatMoney) {
  const map = sizePricesMap(service)
  const vals = PRICING_SIZE_SLUGS.map((s) => map[s]).filter((n) => n != null && Number.isFinite(Number(n))).map(Number)
  if (!vals.length) return formatMoney(service?.price_minor || 0)
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  if (min === max) return formatMoney(min)
  return `${formatMoney(min)}–${formatMoney(max)}`
}

export function emptySizePriceForm(pesos = '') {
  return { small: pesos, medium: pesos, large: pesos, extra_large: pesos }
}

export function sizePricesFromService(service) {
  const map = sizePricesMap(service)
  const out = emptySizePriceForm('')
  if (!Object.keys(map).length) return out
  for (const slug of PRICING_SIZE_SLUGS) {
    out[slug] = map[slug] != null ? String(Number(map[slug]) / 100) : ''
  }
  return out
}
