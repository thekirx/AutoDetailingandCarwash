/**
 * Public plate soft-lookup — returns vehicle make/model/type only (no customer PII).
 */
import { isValidCustomerPlate } from '../src/lib/customerAuth.js'
import { clientIp, rateLimit } from './httpUtil.mjs'
import { adminClient as admin } from './supabaseAdmin.mjs'

function normalizePlate(value) {
  // NFKC first: full-width letters and digits from some phone keyboards (ＤＢ４１３５) become DB4135 (D-009).
  return String(value || '')
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

export async function handlePublicPlateLookup(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }
  if (req.method !== 'GET') {
    res.statusCode = 405
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: 'Method not allowed' }))
    return
  }

  try {
    const ip = clientIp(req)
    rateLimit({ key: `plate-lookup:${ip}`, limit: 30, windowMs: 60_000 })

    const url = new URL(req.url, 'http://localhost')
    const plate = normalizePlate(url.searchParams.get('plate') || '')
    if (plate.length < 4 || !isValidCustomerPlate(plate)) {
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ found: false }))
      return
    }

    const db = admin()
    const { data, error } = await db
      .from('vehicles')
      .select('vehicle_make, vehicle_model, vehicle_type, vehicle_year, color')
      .eq('normalized_plate_number', plate)
      .eq('is_archived', false)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) throw error
    if (!data) {
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ found: false }))
      return
    }

    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json')
    res.end(
      JSON.stringify({
        found: true,
        vehicle_make: data.vehicle_make || '',
        vehicle_model: data.vehicle_model || '',
        vehicle_type: data.vehicle_type || '',
        vehicle_year: data.vehicle_year != null ? String(data.vehicle_year) : '',
        vehicle_color: data.color || '',
      }),
    )
  } catch (err) {
    const status = err.status || 500
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: String(err.message || err) }))
  }
}
