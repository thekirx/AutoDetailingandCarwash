/** Real Google Maps / studio coords fallback when DB lat/lng is missing. Prefer row.latitude/longitude. */
export const BRANCH_GEO = {
  bacoor: { lat: 14.4075665, lng: 120.977126, label: 'Bacoor' },
  batangas: { lat: 13.7762991, lng: 121.0664943, label: 'Batangas' },
}

export const COMING_SOON_BRANCH_GEO = {
  imus: { lat: 14.4297, lng: 120.9367, label: 'Imus' },
  dasmarinas: { lat: 14.3294, lng: 120.9367, label: 'Dasmariñas' },
}

export function haversineKm(a, b) {
  const toRad = (d) => (d * Math.PI) / 180
  const R = 6371
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

function coordsForBranch(row, { includeComingSoon = false } = {}) {
  const rawLat = row?.latitude
  const rawLng = row?.longitude
  if (rawLat != null && rawLat !== '' && rawLng != null && rawLng !== '') {
    const lat = Number(rawLat)
    const lng = Number(rawLng)
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng, label: row.name }
  }
  return BRANCH_GEO[row?.slug] || (includeComingSoon ? COMING_SOON_BRANCH_GEO[row?.slug] || null : null)
}

function originCoords(userCoords) {
  const lat = Number(userCoords?.lat)
  const lng = Number(userCoords?.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return { lat, lng }
}

/** Distance from a pin to one branch, or null when either side has no coordinates. */
export function branchDistanceKm(userCoords, row) {
  const origin = originCoords(userCoords)
  const geo = coordsForBranch(row, { includeComingSoon: true })
  if (!origin || !geo) return null
  return haversineKm(origin, geo)
}

/** @returns {{ slug: string, distanceKm: number, name?: string } | null} */
export function nearestBranchSlug(userCoords, branches = []) {
  const origin = originCoords(userCoords)
  if (!origin) return null
  let best = null
  for (const row of branches) {
    if (row.coming_soon || row.is_active === false) continue
    const geo = coordsForBranch(row)
    if (!geo) continue
    const distanceKm = haversineKm(origin, geo)
    if (!best || distanceKm < best.distanceKm) {
      best = { slug: row.slug, distanceKm, name: row.name || geo.label }
    }
  }
  return best
}

/** Canonical short studio name (strips "Hakum Auto Care" / "Branch" and normalizes Dasmariñas). */
export function branchShortName(nameOrBranch) {
  const slug = typeof nameOrBranch === 'object' && nameOrBranch ? String(nameOrBranch.slug || '').trim().toLowerCase() : ''
  const raw = typeof nameOrBranch === 'object' && nameOrBranch ? nameOrBranch.name || nameOrBranch.slug || '' : nameOrBranch
  const clean = String(raw || '')
    .replace(/^Hakum Auto Care\s*/i, '')
    .replace(/\s*Branch$/i, '')
    .trim()
  if (slug === 'dasmarinas' || /^dasmari(?:n|ñ)as$/i.test(clean)) return 'Dasmariñas'
  return clean || String(raw || '')
}

/** True when a coming-soon Hakum branch is relevant context for the user's location. */
export function shouldHighlightComingSoon(nearestOpen, nearestSoon) {
  if (!nearestSoon || nearestSoon.distanceKm == null) return false
  return nearestOpen?.distanceKm == null || nearestSoon.distanceKm < nearestOpen.distanceKm || nearestSoon.distanceKm <= 12
}

/** Closest coming-soon Hakum branch (Imus or Dasmariñas) for location context. */
export function nearestComingSoonBranch(userCoords, branches = []) {
  const origin = originCoords(userCoords)
  if (!origin) return null
  const pool =
    branches?.some((row) => row.coming_soon)
      ? branches.filter((row) => row.coming_soon)
      : Object.entries(COMING_SOON_BRANCH_GEO).map(([slug, geo]) => ({
          slug,
          name: `Hakum Auto Care ${geo.label}`,
          coming_soon: true,
        }))
  let best = null
  for (const row of pool) {
    const geo = coordsForBranch(row, { includeComingSoon: true })
    if (!geo) continue
    const distanceKm = haversineKm(origin, geo)
    if (!best || distanceKm < best.distanceKm) {
      best = { slug: row.slug, distanceKm, name: row.name || geo.label }
    }
  }
  return best
}
