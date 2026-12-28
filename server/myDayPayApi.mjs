/**
 * My pay for day crew (`/api/staff?operation=my-day-pay`).
 *
 * Crew, Team Leads and detailers are paid per day on the Daily Sheet. The database hides Daily
 * Sheets from them, so this reads with the server's key and returns only the caller's own salary
 * lines. Draft and returned sheets are left out: the Branch Admin may still change those amounts.
 */
import { manilaTodayISO } from '../src/lib/bookingLead.js'
import { bearer, json, setCors } from './httpUtil.mjs'
import { resolveActiveStaff } from './staffAuth.mjs'
import { adminClient as admin } from './supabaseAdmin.mjs'

const SHOWN = { approved: 'paid', submitted: 'waiting' }
const DEFAULT_DAYS = 45
const BATCH = 80

function daysAgo(isoDate, days) {
  const d = new Date(`${isoDate}T12:00:00+08:00`)
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

/** Exported for tests. `since` is a Manila date (YYYY-MM-DD). */
export async function loadMyDayPay(db, staffId, { since } = {}) {
  const from = since || daysAgo(manilaTodayISO(), DEFAULT_DAYS)
  const empty = { days: [], paid_minor: 0, waiting_minor: 0, since: from }
  if (!staffId) return empty

  // Recent shown sheets first (bounded by date), then my lines on them in short batches, so the
  // request stays small however long someone has worked here.
  const sheets = []
  for (let page = 0; ; page++) {
    const { data, error } = await db
      .from('daily_sheets')
      .select('id, branch, business_date, status')
      .in('status', Object.keys(SHOWN))
      .gte('business_date', from)
      .order('business_date', { ascending: false })
      .order('id', { ascending: true })
      .range(page * 1000, page * 1000 + 999)
    if (error) throw error
    sheets.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  if (!sheets.length) return empty
  const byId = new Map(sheets.map((s) => [s.id, s]))

  const lines = []
  const ids = [...byId.keys()]
  for (let i = 0; i < ids.length; i += BATCH) {
    const { data, error } = await db
      .from('daily_sheet_lines')
      .select('id, sheet_id, amount_minor, suggested_minor, reason, paid_from')
      .eq('staff_id', staffId)
      .eq('kind', 'salary')
      .in('sheet_id', ids.slice(i, i + BATCH))
    if (error) throw error
    lines.push(...(data || []))
  }

  const days = lines
    .filter((l) => byId.has(l.sheet_id))
    .map((l) => {
      const s = byId.get(l.sheet_id)
      return {
        business_date: s.business_date,
        branch: s.branch,
        state: SHOWN[s.status],
        amount_minor: Number(l.amount_minor) || 0,
        suggested_minor: l.suggested_minor == null ? null : Number(l.suggested_minor),
        reason: l.reason || null,
        paid_from: l.paid_from === 'gcash' ? 'gcash' : 'cash',
      }
    })
    .sort((a, b) => b.business_date.localeCompare(a.business_date) || a.branch.localeCompare(b.branch))

  const total = (state) => days.filter((d) => d.state === state).reduce((s, d) => s + d.amount_minor, 0)
  return { days, paid_minor: total('paid'), waiting_minor: total('waiting'), since: from }
}

export async function handleMyDayPayRequest(req, res) {
  setCors(res, 'GET, OPTIONS', req)
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' }, req)
  const token = bearer(req)
  if (!token) return json(res, 401, { error: 'Unauthorized' }, req)
  try {
    const db = admin()
    const staff = await resolveActiveStaff(db, token, { select: 'id, role, is_active' })
    if (!staff) return json(res, 401, { error: 'Unauthorized' }, req)
    const out = await loadMyDayPay(db, staff.id)
    return json(res, 200, out, req)
  } catch (err) {
    return json(res, err?.status || 500, { error: String(err?.message || err) }, req)
  }
}
