/**
 * Options for the booking window's Service list: each service on sale once by name, plus the booking's own
 * service when it is not in that list. A service no longer on sale shows its name marked "(retired)", never
 * its raw id.
 */
export function bookingServiceOptions({ formServices = [], services = [], serviceId = '', serviceLabel = '' } = {}) {
  const seen = new Set()
  const base = []
  for (const s of formServices) {
    const key = String(s.name || s.slug || s.id).trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    base.push({ value: s.id, label: s.name })
  }
  if (serviceId && !base.some((o) => o.value === serviceId)) {
    const current = services.find((s) => s.id === serviceId)
    if (current) {
      // Always offer the booking's own service: a selected value without an option shows as a raw id.
      base.unshift({ value: current.id, label: current.name })
    } else {
      const name = String(serviceLabel || '').trim()
      base.unshift({ value: serviceId, label: name ? `${name} (retired)` : 'Retired service' })
    }
  }
  return base
}
