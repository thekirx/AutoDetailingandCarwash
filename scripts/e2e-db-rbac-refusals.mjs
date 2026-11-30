import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { OPS_DEMO_ACCOUNTS } from '../src/lib/demoAccounts.js'

const root = process.cwd()
for (const envFile of ['.env', '.env.local']) {
  try {
    for (const line of readFileSync(resolve(root, envFile), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim()
    }
  } catch {
    /* optional */
  }
}

const url = process.env.VITE_SUPABASE_URL
const anon = process.env.VITE_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
assert.ok(url && anon && service, 'Need VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY')

const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })

async function clientAs(accountId) {
  const acct = OPS_DEMO_ACCOUNTS.find((a) => a.id === accountId)
  assert.ok(acct, `Missing demo account ${accountId}`)
  const sb = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await sb.auth.signInWithPassword({ email: acct.email, password: acct.password })
  assert.ok(!error, `Login failed for ${accountId}: ${error?.message}`)
  return sb
}

async function run() {
  const { data: activeQueue } = await admin
    .from('bookings')
    .select('id, branch, status, final_price_minor, visit_group_id')
    .eq('branch', 'bacoor')
    .in('status', ['waiting', 'final_checking', 'for_payment'])
    .eq('is_archived', false)
    .limit(1)
  const { data: completedRow } = await admin
    .from('bookings')
    .select('id, branch, status')
    .eq('branch', 'bacoor')
    .eq('status', 'completed')
    .limit(1)
  const { data: detailingRow } = await admin
    .from('bookings')
    .select('id, branch, status, final_price_minor, services!inner(pay_category)')
    .eq('branch', 'bacoor')
    .in('services.pay_category', ['detailing', 'ppf'])
    .in('status', ['confirmed', 'waiting', 'in_progress'])
    .limit(1)

  const targetBooking = activeQueue?.[0]
  assert.ok(targetBooking?.id, 'Need an active Bacoor booking for refusal checks')
  const origPrice = targetBooking.final_price_minor

  // 1. Unauthorized direct booking price/service update must fail or affect 0 rows
  for (const roleId of ['crew1', 'sales', 'marketing']) {
    const sb = await clientAs(roleId)
    const { data, error } = await sb
      .from('bookings')
      .update({ final_price_minor: 100 })
      .eq('id', targetBooking.id)
      .select('id')
    const refused = Boolean(error) || !data?.length
    assert.equal(refused, true, `Role ${roleId} was allowed to tamper with booking price!`)
    console.log(`✔ Direct price tamper refused for ${roleId}:`, error?.message || '0 rows matched RLS')
  }

  // Detailer even on a detailing booking must be refused by trg_guard_booking_price_service_modify!
  if (detailingRow?.[0]?.id) {
    const detailerSb = await clientAs('detailer')
    const { data, error } = await detailerSb
      .from('bookings')
      .update({ final_price_minor: 100 })
      .eq('id', detailingRow[0].id)
      .select('id')
    const refused = Boolean(error) || !data?.length
    assert.equal(refused, true, 'Detailer was allowed to tamper with detailing booking price!')
    assert.doesNotMatch(error?.message || '', /no field/i)
    console.log('✔ Detailer price tamper refused by trigger:', error?.message || '0 rows')
  }

  // Confirm booking price completely untouched
  const { data: checkPrice } = await admin.from('bookings').select('final_price_minor').eq('id', targetBooking.id).single()
  assert.equal(checkPrice.final_price_minor, origPrice)

  // 2. Direct bookings status skip & admin direct status write must be refused by trg_guard_booking_status_transition
  const adminSb = await clientAs('admin')
  const { error: adminDirectStatusErr } = await adminSb
    .from('bookings')
    .update({ status: 'completed' })
    .eq('id', targetBooking.id)
    .select('id')
  assert.ok(adminDirectStatusErr, 'Admin direct status tamper must fail!')
  console.log('✔ Admin direct booking status write refused:', adminDirectStatusErr.message)

  const { data: waitingRow } = await admin
    .from('bookings')
    .select('id, status')
    .eq('branch', 'bacoor')
    .eq('status', 'waiting')
    .eq('is_archived', false)
    .limit(1)
  if (waitingRow?.[0]?.id) {
    const tlSb = await clientAs('tl')
    const { error: skipErr } = await tlSb
      .from('bookings')
      .update({ status: 'for_payment' })
      .eq('id', waitingRow[0].id)
      .select('id')
    assert.ok(skipErr, 'Team Lead skipping waiting -> for_payment via direct update must fail!')
    console.log('✔ Direct status skip (waiting -> for_payment) refused:', skipErr.message)
  }

  // 3. admin_override_queue_status refusals (completed booking & 'for_payment' jump & crewless in_progress)
  if (completedRow?.[0]?.id) {
    const { error } = await adminSb.rpc('admin_override_queue_status', {
      input_booking_id: completedRow[0].id,
      input_next_status: 'in_progress',
      input_reason: 'Test completed refusal',
    })
    assert.ok(error, 'Override on completed ticket should have failed!')
    assert.match(error.message, /completed or cancelled/i)
    console.log('✔ Override on completed booking refused:', error.message)
  }

  const { error: jumpPayErr } = await adminSb.rpc('admin_override_queue_status', {
    input_booking_id: targetBooking.id,
    input_next_status: 'for_payment',
    input_reason: 'Test for_payment jump refusal',
  })
  assert.ok(jumpPayErr, 'Override directly to for_payment must fail!')
  console.log('✔ Override jump to for_payment refused:', jumpPayErr.message)

  // 4. complete_pos_sale server boundary: reject handoff checkout with missing service_id (assert_pos_sale_integrity)
  const opsLeadSb = await clientAs('opslead')
  const { data: pendingHandoff } = await admin
    .from('pos_handoffs')
    .select('id, branch')
    .eq('status', 'pending')
    .limit(1)
  if (pendingHandoff?.[0]?.id) {
    const { error: badHandoffErr } = await opsLeadSb.rpc('complete_pos_sale', {
      payload: {
        branch: pendingHandoff[0].branch,
        payment_method: 'cash',
        status: 'paid',
        pos_handoff_id: pendingHandoff[0].id,
        lines: [{ item_type: 'service', service_id: null, item_name: 'Broken', quantity: 1, unit_price_minor: 0 }],
      },
    })
    assert.ok(badHandoffErr, 'POS sale with missing service_id on handoff must fail at SQL RPC boundary!')
    assert.doesNotMatch(badHandoffErr.message, /Only Super Admin/i, 'operations_lead must not fail role check!')
    console.log('✔ POS handoff missing service_id refused cleanly & ops_lead role permitted:', badHandoffErr.message)
  }

  // Test crewless override into in_progress using an isolated waiting booking without crew
  const { data: waitingNoCrew } = await admin
    .from('bookings')
    .select('id, visit_group_id, queue_assignments(id), services!inner(pay_category)')
    .eq('status', 'waiting')
    .eq('is_archived', false)
    .not('services.pay_category', 'in', '(ppf,detailing)')
    .limit(10)
  const crewless = (waitingNoCrew || []).find((r) => !r.queue_assignments?.length)
  if (crewless) {
    const { error: crewErr } = await adminSb.rpc('admin_override_queue_status', {
      input_booking_id: crewless.id,
      input_next_status: 'in_progress',
      input_reason: 'Test crewless in_progress refusal',
    })
    assert.ok(crewErr, 'Override into in_progress without present crew must fail!')
    console.log('✔ Override into in_progress without crew refused:', crewErr.message)
  }

  console.log('ALL SERVER RBAC, TRANSITION, & POS INTEGRITY REFUSAL CHECKS PASSED')
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
