// Read-only: mint a session for QA accounts (no password, as /api/demo-login does) and time the heaviest app reads.
import { createClient } from '@supabase/supabase-js'
const url = process.env.VITE_SUPABASE_URL, anon = process.env.VITE_SUPABASE_ANON_KEY, service = process.env.SUPABASE_SERVICE_ROLE_KEY
const opts = { auth: { persistSession: false, autoRefreshToken: false } }
async function as(email) {
  const { data: link, error: e1 } = await createClient(url, service, opts).auth.admin.generateLink({ type: 'recovery', email })
  if (e1) throw e1
  const c = createClient(url, anon, opts)
  const { error } = await c.auth.verifyOtp({ type: 'recovery', token_hash: link.properties.hashed_token })
  if (error) throw error
  return c
}
const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)
const year = Number(today.slice(0, 4))
const reads = {
  'finance_daily_pl 2y (Finance home)': (c) => c.from('finance_daily_pl').select('branch, period_date, kind, category, amount_minor').gte('period_date', `${year - 1}-01-01`).lte('period_date', today).order('period_date', { ascending: false }).order('branch').range(0, 999),
  'finance_daily_pl month': (c) => c.from('finance_daily_pl').select('*').gte('period_date', today.slice(0, 8) + '01').lte('period_date', today).range(0, 999),
  'expenses paid latest 8': (c) => c.from('expenses').select('id, title, description, total_minor, branch, status, updated_at, expense_categories(*)').eq('status', 'paid').order('updated_at', { ascending: false }).limit(8),
  'crew_kpi_summary count': (c) => c.from('crew_kpi_summary').select('staff_id', { count: 'exact', head: true }),
  'vehicles latest 1000': (c) => c.from('vehicles').select('id, customer_id, plate_number').eq('is_archived', false).order('created_at', { ascending: false }).range(0, 999),
  'queue_assignments 1000': (c) => c.from('queue_assignments').select('id, staff_id, status').order('created_at', { ascending: false }).range(0, 999),
  'bookings 1000': (c) => c.from('bookings').select('id, status, branch').order('created_at', { ascending: false }).range(0, 999),
  'sales 1000': (c) => c.from('sales').select('id, total_minor').order('occurred_at', { ascending: false }).range(0, 999),
  'customers 1000': (c) => c.from('customers').select('id, full_name').range(0, 999),
  'staff_attendance 1000': (c) => c.from('staff_attendance').select('id').range(0, 999),
  'staff_profiles me': (c) => c.from('staff_profiles').select('*').limit(1),
}
const who = (process.env.WHO || 'bossmich@hakumautocare.com,admin@hakumautocare.com,teamlead@hakumautocare.com').split(',')
for (const email of who) {
  const c = await as(email)
  for (const [name, q] of Object.entries(reads)) {
    const times = []; let n = 0, err = ''
    for (let i = 0; i < 3; i++) { const t = performance.now(); const r = await q(c); times.push(Math.round(performance.now() - t)); n = r.count ?? r.data?.length ?? 0; if (r.error) err = r.error.code + ' ' + r.error.message.slice(0, 60) }
    console.log(email.split('@')[0].padEnd(10), name.padEnd(36), 'ms', times.join('/').padEnd(16), 'rows', n, err)
  }
}
