/**
 * Read-only: did our texts reach phones? (D-070)
 *   node --env-file=.env scripts/sms-delivery-audit.mjs [since=YYYY-MM-DD]
 * For each BusyBee text logged as sent, asks BrandTxt for its delivery report and classifies it with
 * smsDeliveryVerdict. Sends nothing. Prints no keys and only the last 3 digits of each number.
 */
import process from 'node:process'
import { createClient } from '@supabase/supabase-js'
import { smsDeliveryVerdict } from '../server/busybee.mjs'

const since = process.argv[2] || new Date(Date.now() - 14 * 86400e3).toISOString().slice(0, 10)
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const base = (process.env.BUSYBEE_API_BASE_URL || 'https://app.brandtxt.io').replace(/\/$/, '')
const auth = { ApiKey: process.env.BUSYBEE_API_KEY, ClientId: process.env.BUSYBEE_CLIENT_ID }

const { data, error } = await db.from('sms_events').select('created_at, event_type, phone, provider_response')
  .eq('provider', 'busybee').eq('status', 'sent').gte('created_at', since).order('created_at')
if (error) throw error
const byDay = {}
for (const row of data) {
  let id = null
  try { id = JSON.parse(row.provider_response).Data[0].MessageId } catch { /* no id */ }
  let report = null
  if (id) {
    const res = await fetch(`${base}/api/v2/MessageStatus?${new URLSearchParams({ ...auth, MessageId: id })}`, { signal: AbortSignal.timeout(20000) })
    report = (await res.json().catch(() => null))?.Data || null
    await new Promise((r) => setTimeout(r, 250))
  }
  const verdict = smsDeliveryVerdict(report)
  const day = row.created_at.slice(0, 10)
  byDay[day] ??= { delivered: 0, unconfirmed: 0, failed: 0, pending: 0, no_report: 0 }
  byDay[day][verdict]++
  console.log(row.created_at.slice(0, 16), row.event_type.padEnd(22), `…${String(row.phone).slice(-3)}`, verdict, id || '')
}
console.table(byDay)
const all = Object.values(byDay).reduce((a, d) => ({ ok: a.ok + d.delivered, bad: a.bad + d.unconfirmed + d.failed }), { ok: 0, bad: 0 })
console.log(`${data.length} texts since ${since}: ${all.ok} confirmed by the network, ${all.bad} not.`)
