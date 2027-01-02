import { canAccessCrm } from '../src/auth/permissions.js'
import { bearer, json, readJsonBody, setCors } from './httpUtil.mjs'
import { resolveActiveStaff } from './staffAuth.mjs'
import { adminClient as admin } from './supabaseAdmin.mjs'

const MAX_IDS = 200

/**
 * B-035: how many phones each customer has signed up for alerts. Only counts leave the server, never an
 * endpoint or a key. A customer with no device is 0, and a row for someone not asked about is ignored.
 * @param {{user_id?: string, endpoint?: string}[]} rows
 * @param {string[]} ids
 */
export function countPushDevices(rows, ids) {
  const wanted = new Set(ids)
  const seen = new Map(ids.map((id) => [id, new Set()]))
  for (const row of rows || []) {
    if (!row?.user_id || !wanted.has(row.user_id) || !row.endpoint) continue
    seen.get(row.user_id).add(row.endpoint)
  }
  return Object.fromEntries(ids.map((id) => [id, seen.get(id).size]))
}

/**
 * POST /api/push-devices  { customer_ids: string[] }  → { devices: { [customerId]: number } }
 * Read only. Staff with CRM access. The device table can only be read by its owner from the browser,
 * so staff get counts through here.
 */
export async function handlePushDevicesRequest(req, res) {
  setCors(res, 'POST, OPTIONS')
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' })
  const token = bearer(req)
  if (!token) return json(res, 401, { error: 'Unauthorized' })
  const db = admin()
  const staff = await resolveActiveStaff(db, token, { select: 'id, role, is_active, permission_grants, branch_slug' })
  if (!staff || !canAccessCrm(staff)) return json(res, 403, { error: 'Forbidden' })

  const body = await readJsonBody(req)
  const ids = [...new Set((Array.isArray(body.customer_ids) ? body.customer_ids : []).map((v) => String(v || '').trim()).filter(Boolean))]
  if (!ids.length) return json(res, 400, { error: 'customer_ids is required.' })
  if (ids.length > MAX_IDS) return json(res, 400, { error: `At most ${MAX_IDS} customers at a time.` })

  const { data, error } = await db.from('push_subscriptions').select('user_id, endpoint').in('user_id', ids)
  if (error) return json(res, 400, { error: error.message })
  return json(res, 200, { devices: countPushDevices(data || [], ids) })
}
