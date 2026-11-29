import { clientIp, json, setCors } from './httpUtil.mjs'

function safeDecode(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  try {
    return decodeURIComponent(raw).trim()
  } catch {
    return raw
  }
}

function isPublicIp(ip) {
  const clean = String(ip || '').trim().toLowerCase()
  if (!clean || clean === 'unknown' || clean === '::1' || clean === 'localhost') return false
  if (clean.startsWith('127.') || clean.startsWith('10.') || clean.startsWith('192.168.')) return false
  if (clean.startsWith('::ffff:127.') || clean.startsWith('::ffff:10.') || clean.startsWith('::ffff:192.168.')) {
    return false
  }
  const m172 = clean.match(/^(?:::ffff:)?172\.(\d+)\./)
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return false
  if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) return false
  return true
}

function normalizeGeoPayload({ lat, lng, city = '', region = '', country = '' }) {
  const numLat = Number(lat)
  const numLng = Number(lng)
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return null
  if (numLat < -90 || numLat > 90 || numLng < -180 || numLng > 180) return null
  if (numLat === 0 && numLng === 0) return null

  const cleanCity = safeDecode(city)
  const cleanRegion = safeDecode(region)
  const cleanCountry = safeDecode(country)
  const label = cleanCity || cleanRegion || cleanCountry || 'Your area'
  const addressParts = [cleanCity, cleanRegion, cleanCountry].filter(
    (part, idx, arr) => part && arr.indexOf(part) === idx,
  )

  return {
    ok: true,
    lat: numLat,
    lng: numLng,
    city: cleanCity,
    region: cleanRegion,
    country: cleanCountry,
    label,
    address: addressParts.join(', ') || label,
    source: 'ip',
    approximate: true,
  }
}

function fromVercelHeaders(headers = {}) {
  return normalizeGeoPayload({
    lat: headers['x-vercel-ip-latitude'],
    lng: headers['x-vercel-ip-longitude'],
    city: headers['x-vercel-ip-city'],
    region: headers['x-vercel-ip-country-region'],
    country: headers['x-vercel-ip-country'],
  })
}

async function lookupExternalIp(ip, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') return null
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 3000) : null
  try {
    const endpoint = isPublicIp(ip) ? `https://ipwho.is/${encodeURIComponent(ip)}` : 'https://ipwho.is/'
    const res = await fetchImpl(endpoint, {
      headers: { Accept: 'application/json' },
      ...(ctrl ? { signal: ctrl.signal } : {}),
    })
    if (!res?.ok) return null
    const data = await res.json()
    if (data?.success === false) return null
    return normalizeGeoPayload({
      lat: data?.latitude,
      lng: data?.longitude,
      city: data?.city,
      region: data?.region,
      country: data?.country,
    })
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Public read-only coarse IP location lookup for devices whose GPS times out.
 * Prefers Vercel edge geo headers and falls back to ipwho.is on local dev/preview.
 */
export async function handleIpLocationRequest(req, res, { fetchImpl = globalThis.fetch } = {}) {
  if (req?.method === 'OPTIONS') {
    setCors(res, 'GET, HEAD, OPTIONS', req)
    res.statusCode = 204
    res.end()
    return
  }
  if (req?.method && req.method !== 'GET' && req.method !== 'HEAD') {
    return json(res, 405, { ok: false, error: 'Method not allowed' }, req)
  }

  res.setHeader('Cache-Control', 'no-store')
  const edgeGeo = fromVercelHeaders(req?.headers || {})
  const geo = edgeGeo || (await lookupExternalIp(clientIp(req), fetchImpl))

  if (!geo) {
    return json(res, 503, { ok: false, error: 'Approximate network location unavailable' }, req)
  }
  return json(res, 200, geo, req)
}
