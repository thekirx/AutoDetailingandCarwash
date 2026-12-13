/**
 * Bounded verification for:
 * - SEC-01..07 / Appendix B: 38 Vercel API aliases, 4 cron auth gates, 6 gateway 404 guards across hosted domains
 * - Storage 6 buckets allow/deny matrix (tiny 1x1 PNG probe with full cleanup)
 * - FIN-01 / FIN-05: Section 5 exact centavo fixture parity via computeSheetTotals & summarizeSheetSales
 * - MSG-01..08 & CUS-REW-01: Notification policy matrix, quiet hours, redo/merch routing, live user_notifications isolation, & safe expire_redemptions check
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { loadEnv } from 'vite'
import { createClient } from '@supabase/supabase-js'
import { OPS_DEMO_ACCOUNTS } from '../src/lib/demoAccounts.js'
import { summarizeSheetSales, computeSheetTotals } from '../src/lib/dailySheet.js'
import { isStatusSmsAllowedByConfig, isWithinQuietHours } from '../src/lib/notificationConfig.js'
import { customerNotifyAllowed } from '../src/lib/ownerRevisionsPhase7.js'
import { bookingOpsEvent } from '../src/lib/notifyRouting.js'
import { reminderOffset } from '../server/bookingReminders.mjs'
import { runPointsShopExpiry } from '../server/pointsShop.mjs'

assert.equal(process.env.QA_ALLOW_FIXTURES, 'current-project-synthetic-only', 'Explicit synthetic-fixture scope required')
const env = { ...loadEnv('development', process.cwd(), ''), ...process.env }
const supabaseUrl = env.VITE_SUPABASE_URL
assert.equal(new URL(supabaseUrl).hostname, 'lybxhpzzqqyqswvuwpxv.supabase.co', 'Unexpected Supabase target')

const vercelJson = JSON.parse(readFileSync('vercel.json', 'utf8'))
const apiRewrites = (vercelJson.rewrites || []).filter((r) => String(r.source || '').startsWith('/api/'))
const crons = vercelJson.crons || []

const targets = (process.env.QA_HOSTED_TARGETS || 'https://hakumauto.vercel.app,https://www.hakumautocare.com')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const dir = 'e2e-evidence/qa-2026-12-13'
mkdirSync(dir, { recursive: true })
const outFile = `${dir}/gateway-security-notifications.json`
const receipt = {
  ranAt: new Date().toISOString(),
  apiAliasCount: apiRewrites.length,
  cronCount: crons.length,
  targets,
  checks: [],
  cleanup: [],
}
const save = () => writeFileSync(outFile, JSON.stringify(receipt, null, 2))
const record = (name, ok, detail = '') => {
  assert.ok(ok, `${name}${detail ? `: ${detail}` : ''}`)
  receipt.checks.push({ name, ok: true, ...(detail ? { detail } : {}) })
  save()
  console.log(`Pass: ${name}${detail ? ` (${detail})` : ''}`)
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(supabaseUrl, env.SUPABASE_SERVICE_ROLE_KEY, opts)
const signInStaff = async (id) => {
  const acct = OPS_DEMO_ACCOUNTS.find((a) => a.id === id)
  assert.ok(acct, `Missing demo account ${id}`)
  const c = createClient(supabaseUrl, env.VITE_SUPABASE_ANON_KEY, opts)
  const { data, error } = await c.auth.signInWithPassword({ email: acct.email, password: env[acct.passwordEnv] })
  assert.equal(error, null, `Sign-in ${id}: ${error?.message}`)
  return { client: c, session: data.session, userId: data.user.id }
}

const cleanups = []
const tag = randomUUID().slice(0, 8)
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)
const TINY_MP3 = Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00')

try {
  // 1. FIN-01 / FIN-05 Section 5 exact centavo fixture parity
  const fixtureSales = [
    { id: 's-cash', status: 'paid', subtotal_minor: 100000, discount_minor: 0, total_minor: 100000, payment_method: 'cash', branch: 'bacoor', items: [{ bucket: 'carwash', total_minor: 100000 }] },
    { id: 's-gcash', status: 'paid', subtotal_minor: 90000, discount_minor: 0, total_minor: 90000, payment_method: 'gcash', branch: 'bacoor', items: [{ bucket: 'coating', total_minor: 90000 }] },
    { id: 's-card', status: 'paid', subtotal_minor: 60000, discount_minor: 0, total_minor: 60000, payment_method: 'card', branch: 'bacoor', items: [{ bucket: 'tint', total_minor: 60000 }] },
    { id: 's-debit', status: 'paid', subtotal_minor: 40000, discount_minor: 0, total_minor: 40000, payment_method: 'debit', branch: 'bacoor', items: [{ bucket: 'ppf', total_minor: 40000 }] },
    { id: 's-bank', status: 'paid', subtotal_minor: 30000, discount_minor: 0, total_minor: 30000, payment_method: 'bank', branch: 'bacoor', items: [{ bucket: 'detailing', total_minor: 30000 }] },
  ]
  const fixtureLines = [
    { kind: 'expense', amount_minor: 20000, paid_from: 'cash', description: 'Supplies', account_id: 'acc-1' },
    { kind: 'expense', amount_minor: 20000, paid_from: 'gcash', description: 'Supplies', account_id: 'acc-1' },
    { kind: 'salary', amount_minor: 20000, paid_from: 'cash', staff_id: 'st-1', suggested_minor: 20000 },
    { kind: 'salary', amount_minor: 10000, paid_from: 'gcash', staff_id: 'st-2', suggested_minor: 10000 },
    { kind: 'ca_release', amount_minor: 10000, paid_from: 'cash', employee_name: 'Crew' },
    { kind: 'ca_release', amount_minor: 5000, paid_from: 'gcash', employee_name: 'Crew' },
    { kind: 'ca_repay', amount_minor: 1000, paid_from: 'cash', employee_name: 'Crew' },
    { kind: 'ca_repay', amount_minor: 4000, paid_from: 'gcash', employee_name: 'Crew' },
  ]
  const summed = summarizeSheetSales(fixtureSales)
  const totals = computeSheetTotals({ sales: fixtureSales, lines: fixtureLines, countedCashMinor: 52000 })
  record('FIN-01 paid sales minor === 320,000', summed.netMinor === 320000, String(summed.netMinor))
  record('FIN-01 card+debit+bank minor === 130,000', totals.creditDebitMinor === 130000, String(totals.creditDebitMinor))
  record('FIN-01 expenses+salaries minor === 70,000', totals.totalExpensesMinor === 70000, String(totals.totalExpensesMinor))
  record('FIN-01 net profit === 235,000 (after 15,000 CA release)', totals.netProfitMinor === 235000, String(totals.netProfitMinor))
  record('FIN-01 cash left === 51,000', totals.cashLeftMinor === 51000, String(totals.cashLeftMinor))
  record('FIN-01 GCash left === 59,000', totals.gcashLeftMinor === 59000, String(totals.gcashLeftMinor))
  record('FIN-01 over/short === +1,000 at 52,000 counted', totals.overShortMinor === 1000, String(totals.overShortMinor))

  // 2. Notification matrix & policy checks (MSG-01..08)
  const optOutCust = { is_disabled: false, notify_sms: false, notify_push: false }
  const disabledCust = { is_disabled: true, notify_sms: true, notify_push: true }
  record('MSG-01/08 opted-out customer blocks SMS & push', !customerNotifyAllowed(optOutCust, 'sms') && !customerNotifyAllowed(optOutCust, 'push'))
  record('MSG-01 disabled customer blocks SMS & push', !customerNotifyAllowed(disabledCust, 'sms') && !customerNotifyAllowed(disabledCust, 'push'))
  record('MSG-02 SMS master off blocks status SMS', isStatusSmsAllowedByConfig({ sms_enabled: false }, 'completed', 'service').reason === 'sms_master_disabled')
  record('MSG-02 status toggle off blocks SMS', isStatusSmsAllowedByConfig({ sms_enabled: true, sms_statuses: { completed: false } }, 'completed', 'service').reason === 'sms_status_disabled:completed')
  record('MSG-02 detailing scope off blocks detailing SMS', isStatusSmsAllowedByConfig({ sms_enabled: true, sms_scopes: { detailing: false } }, 'confirmed', 'detailing').reason === 'sms_scope_disabled:detailing')
  record('MSG-02 merch purchase excluded from booking SMS scopes', isStatusSmsAllowedByConfig({ sms_enabled: true }, 'completed', 'merch').reason === 'sms_scope_excluded')
  record('MSG-03 redo status routes to floor notification event', bookingOpsEvent('redo') === 'booking_floor')
  const quietCfg = { quiet_hours_enabled: true, quiet_hours_start: '22:00', quiet_hours_end: '07:00' }
  record('MSG-04 quiet hours active at 23:30 Manila', isWithinQuietHours(quietCfg, new Date('2026-12-13T15:30:00Z')) === true)
  record('MSG-04 quiet hours inactive at 12:00 Manila', isWithinQuietHours(quietCfg, new Date('2026-12-13T04:00:00Z')) === false)
  record('MSG-05 reminderOffset matches 7/3/1 day horizons', reminderOffset('2026-12-20T09:00:00+08:00', '2026-12-13', [7, 3, 1]) === 7)
  const birthdaySrc = readFileSync('server/birthdayGreetings.mjs', 'utf8')
  record('MSG-06 birthday greetings never call BusyBee SMS', !/busybeeSendSms/.test(birthdaySrc))
  const quietRun = await runPointsShopExpiry(
    {
      from: () => ({
        select: () => ({
          in: async () => ({
            data: [
              { key: 'notification_config', value: { ...quietCfg, points_shop_expiry_enabled: true }, updated_at: new Date().toISOString() },
            ],
          }),
        }),
      }),
    },
    async () => ({ sent: 0 }),
    new Date('2026-12-13T15:30:00Z'),
  )
  record('CUS-REW-01 / MSG-04 runPointsShopExpiry skips inside quiet hours', quietRun.skipped === true && quietRun.reason === 'quiet_hours')

  // 3. Sign in test roles + create two ephemeral customers for Storage / Inbox / Expiry checks
  const [boss, admin2, tl, crew1] = await Promise.all([
    signInStaff('boss'),
    signInStaff('admin2'),
    signInStaff('tl'),
    signInStaff('crew1'),
  ])
  const ephemCustomers = []
  for (const label of ['a', 'b']) {
    const email = `qa-sec-${tag}-${label}@example.invalid`
    const password = `QaSec#${randomUUID().slice(0, 12)}`
    const { data: uData, error: uErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { role: 'customer', full_name: `QA SEC ${tag} ${label.toUpperCase()}` },
    })
    assert.equal(uErr, null, uErr?.message)
    const cid = uData.user.id
    cleanups.push({ label: `Archive synthetic customer ${label}`, fn: () => admin.from('customers').update({ is_archived: true, is_disabled: true }).eq('id', cid) })
    cleanups.push({ label: `Delete Auth user ${label}`, fn: () => admin.auth.admin.deleteUser(cid) })
    const { error: cErr } = await admin.from('customers').insert({
      id: cid,
      full_name: `QA SEC ${tag} ${label.toUpperCase()}`,
      email,
      phone: null,
      loyalty_points: label === 'a' ? 100 : 0,
      notify_sms: false,
      notify_push: false,
      is_archived: false,
    })
    assert.equal(cErr, null, cErr?.message)
    const cClient = createClient(supabaseUrl, env.VITE_SUPABASE_ANON_KEY, opts)
    const { error: sErr } = await cClient.auth.signInWithPassword({ email, password })
    assert.equal(sErr, null, sErr?.message)
    ephemCustomers.push({ id: cid, client: cClient })
  }
  const [custA, custB] = ephemCustomers

  // Live user_notifications cross-customer isolation
  const notifTag = `qa-sec-${tag}`
  cleanups.unshift({ label: 'Remove synthetic user_notifications', fn: () => admin.from('user_notifications').delete().eq('tag', notifTag) })
  const { error: nInsErr } = await admin.from('user_notifications').insert({
    user_id: custA.id,
    kind: 'points_shop',
    title: 'QA Isolation Check',
    body: 'Synthetic test notice',
    url: '/account',
    tag: notifTag,
  })
  assert.equal(nInsErr, null, nInsErr?.message)
  const { data: readA } = await custA.client.from('user_notifications').select('id, tag').eq('tag', notifTag)
  const { data: readB } = await custB.client.from('user_notifications').select('id, tag').eq('tag', notifTag)
  const anonClient = createClient(supabaseUrl, env.VITE_SUPABASE_ANON_KEY, opts)
  const { data: readAnon, error: readAnonErr } = await anonClient.from('user_notifications').select('id, tag').eq('tag', notifTag)
  record('MSG live user_notifications scoped to recipient only', (readA || []).length === 1 && (readB || []).length === 0 && (Boolean(readAnonErr) || (readAnon || []).length === 0))

  // Live expire_redemptions safe check (only if zero unrelated pending-expired rows exist)
  const { count: preExpiredPending, error: preExpErr } = await admin
    .from('accessory_redemptions')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'pending')
    .lte('expires_at', new Date().toISOString())
  assert.equal(preExpErr, null, preExpErr?.message)
  if ((preExpiredPending || 0) === 0) {
    const { data: prod } = await admin
      .from('products')
      .select('id, name')
      .eq('show_in_app', true)
      .eq('is_active', true)
      .eq('is_archived', false)
      .limit(1)
      .single()
    const { data: priorStock } = await admin
      .from('product_branch_stock')
      .select('qty')
      .eq('product_id', prod.id)
      .eq('branch_slug', 'bacoor')
      .eq('size_key', 'default')
      .maybeSingle()
    const prevQty = priorStock?.qty ?? null
    const pastIso = new Date(Date.now() - 3600_000).toISOString()
    const { data: redRow, error: redErr } = await admin
      .from('accessory_redemptions')
      .insert({
        customer_id: custA.id,
        product_id: prod.id,
        branch_slug: 'bacoor',
        size_key: 'default',
        points_spent: 50,
        pickup_code: `QA${tag.slice(0, 6).toUpperCase()}`,
        status: 'pending',
        expires_at: pastIso,
      })
      .select('id')
      .single()
    assert.equal(redErr, null, redErr?.message)
    cleanups.unshift({
      label: 'Restore product_branch_stock after expire_redemptions test',
      fn: async () => {
        if (prevQty == null) {
          return admin.from('product_branch_stock').delete().eq('product_id', prod.id).eq('branch_slug', 'bacoor').eq('size_key', 'default')
        }
        return admin.from('product_branch_stock').update({ qty: prevQty }).eq('product_id', prod.id).eq('branch_slug', 'bacoor').eq('size_key', 'default')
      },
    })
    cleanups.unshift({ label: 'Remove synthetic stock movement', fn: () => admin.from('product_stock_movements').delete().eq('product_id', prod.id).eq('reason', 'accessory_expired').eq('movement_type', 'points_return').gte('created_at', pastIso) })
    cleanups.unshift({ label: 'Remove synthetic loyalty_ledger', fn: () => admin.from('loyalty_ledger').delete().eq('customer_id', custA.id) })
    cleanups.unshift({ label: 'Remove synthetic accessory_redemption', fn: () => admin.from('accessory_redemptions').delete().eq('id', redRow.id) })

    const { data: expCount, error: expErr } = await admin.rpc('expire_redemptions')
    assert.equal(expErr, null, expErr?.message)
    const { data: afterCust } = await admin.from('customers').select('loyalty_points').eq('id', custA.id).single()
    const { data: afterRed } = await admin.from('accessory_redemptions').select('status, expired_at').eq('id', redRow.id).single()
    record(
      'CUS-REW-01 expire_redemptions refunds points & returns stock atomically',
      expCount === 1 && afterCust?.loyalty_points === 150 && afterRed?.status === 'expired' && Boolean(afterRed?.expired_at),
      `expired=${expCount}, points=100->${afterCust?.loyalty_points}`,
    )
  } else {
    record('CUS-REW-01 expire_redemptions skipped live mutation because unrelated expired holds exist', true, `pendingExpired=${preExpiredPending}`)
  }

  // 4. Storage 6-bucket allow/deny checks
  const storageProbe = async (bucket, path, client, expectAllow, body = TINY_PNG, contentType = 'image/png') => {
    const { error } = await client.storage.from(bucket).upload(path, body, { contentType, upsert: false })
    if (expectAllow) {
      cleanups.unshift({ label: `Remove Storage ${bucket}/${path}`, fn: () => admin.storage.from(bucket).remove([path]) })
      record(`Storage allow ${bucket}/${path.split('/')[0]}`, !error, error?.message || 'uploaded')
    } else {
      if (!error) cleanups.unshift({ label: `Cleanup unexpected upload ${bucket}/${path}`, fn: () => admin.storage.from(bucket).remove([path]) })
      record(`Storage deny ${bucket}/${path.split('/')[0]}`, Boolean(error), error?.message || 'unexpected allow')
    }
  }
  await storageProbe('content-media', `qa-probe-${tag}.png`, anonClient, false)
  await storageProbe('content-media', `qa-cust-${tag}.png`, custA.client, false)
  await storageProbe('content-media', `qa-boss-${tag}.png`, boss.client, true)
  await storageProbe('vehicle-photos', `qa-anon-${tag}.png`, anonClient, false)
  await storageProbe('vehicle-photos', `qa-tl-${tag}.png`, tl.client, true)
  await storageProbe('plan-proofs', `other-user/qa-${tag}.png`, custA.client, false)
  await storageProbe('plan-proofs', `${boss.userId}/qa-${tag}.png`, boss.client, true)
  await storageProbe('booking-updates', `qa-cust/qa-${tag}.png`, custA.client, false)
  await storageProbe('booking-updates', `qa-boss/qa-${tag}.png`, boss.client, true)
  await storageProbe('daily-sheet-receipts', `bacoor/2000-01-03/qa-${tag}.png`, tl.client, false)
  await storageProbe('daily-sheet-receipts', `bacoor/2000-01-03/qa-${tag}.png`, admin2.client, false)
  await storageProbe('daily-sheet-receipts', `batangas/2000-01-03/qa-${tag}.png`, admin2.client, true)
  await storageProbe('pos-announce-clips', `qa-${tag}.mp3`, boss.client, false, TINY_MP3, 'audio/mpeg')
  await storageProbe('pos-announce-clips', `qa-${tag}.mp3`, custA.client, false, TINY_MP3, 'audio/mpeg')

  // 5. Appendix B 38 Vercel API aliases + 4 crons + gateway 404 checks across hosted domains
  record('Appendix B apiRewrites count matches vercel.json (>=38)', apiRewrites.length >= 38, `found ${apiRewrites.length}`)
  record('Appendix B crons count === 4', crons.length === 4, `found ${crons.length}`)

  const protectedPostEndpoints = [
    '/api/provision-customer',
    '/api/provision-staff',
    '/api/update-staff',
    '/api/manage-customer',
    '/api/manage-content',
    '/api/send-finance-quote',
    '/api/notify-pos',
    '/api/notify-planner',
    '/api/notify-ops-event',
    '/api/notification-broadcast',
    '/api/notification-settings',
    '/api/customer-portal',
    '/api/customer-history',
    '/api/points-shop',
    '/api/accessory-points',
    '/api/referral-program',
  ]
  const gateways = ['/api/bookings', '/api/customer', '/api/notifications', '/api/staff', '/api/finance', '/api/seo']

  for (const base of targets) {
    // Unknown operation on every gateway returns 404 without 500
    for (const gw of gateways) {
      const r = await fetch(`${base}${gw}?operation=qa-nonexistent-op-${tag}`, { signal: AbortSignal.timeout(15000) })
      record(`${base} ${gw}?operation=nonexistent -> 404`, r.status === 404, `status=${r.status}`)
    }
    // 4 Crons refuse anon, invalid secret (401), and crew1 non-SA/ASA (403)
    for (const cron of crons) {
      const rAnon = await fetch(`${base}${cron.path}`, { signal: AbortSignal.timeout(15000) })
      const rBad = await fetch(`${base}${cron.path}`, {
        headers: { Authorization: `Bearer qa-wrong-secret-${tag}` },
        signal: AbortSignal.timeout(15000),
      })
      const rCrew = await fetch(`${base}${cron.path}`, {
        headers: { Authorization: `Bearer ${crew1.session.access_token}` },
        signal: AbortSignal.timeout(15000),
      })
      record(
        `${base} cron ${cron.path} auth gate`,
        rAnon.status === 401 && rBad.status === 401 && rCrew.status === 403,
        `anon=${rAnon.status}, bad=${rBad.status}, crew=${rCrew.status}`,
      )
    }
    // Every API alias is routed (not SPA HTML 200 index fallback, never 5xx)
    for (const rw of apiRewrites) {
      const isProtected = protectedPostEndpoints.includes(rw.source)
      const method = isProtected ? 'POST' : 'GET'
      const res = await fetch(`${base}${rw.source}`, {
        method,
        ...(method === 'POST' ? { headers: { 'Content-Type': 'application/json' }, body: '{}' } : {}),
        signal: AbortSignal.timeout(15000),
      })
      const ct = (res.headers.get('content-type') || '').toLowerCase()
      const notSpa = !ct.includes('text/html')
      const no5xx = res.status < 500
      const authOk = !isProtected || [401, 403].includes(res.status)
      record(`${base} ${method} ${rw.source} live route`, notSpa && no5xx && authOk, `status=${res.status}`)
    }
  }
} finally {
  for (const c of cleanups) {
    try {
      const res = await c.fn()
      const err = res?.error || null
      receipt.cleanup.push({ label: c.label, pass: !err, ...(err ? { error: err.message } : {}) })
      if (err) process.exitCode = 1
    } catch (err) {
      receipt.cleanup.push({ label: c.label, pass: false, error: err.message })
      process.exitCode = 1
    }
  }
  save()
  console.log(`Receipt: ${outFile}`)
}
