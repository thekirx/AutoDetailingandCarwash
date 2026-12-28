/**
 * Paint-maintenance reminders: a car is only marked "reminded" when the customer was actually reached.
 *
 * Found live (24 Dec): 12 schedules were stamped last_notified_at on 23 Dec, but no reminder was ever written
 * to anyone's inbox. Those customers have app notifications off (1,787 of 1,818 do), and the reminder sends no
 * SMS, so nothing reached them, yet the stamp told the owner they were reminded and the cron waited
 * 30 days before trying again.
 *
 * Runs the real server code against the local fake of Supabase (127.0.0.1 only).
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { startFakeBackend } from './helpers/fakeBackend.js'

const ENV_KEYS = ['SUPABASE_URL', 'VITE_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']
const saved = {}
let fake
let db
let sendPaintMaintenanceReminder
let runMaintenanceReminders

const PUSH_ON = '11111111-1111-4111-8111-111111111111'
const PUSH_OFF = '22222222-2222-4222-8222-222222222222'
const NOON_MANILA = new Date('2026-12-24T04:00:00Z')

const schedule = (over = {}) => ({
  id: 'sch-1',
  plate_number: 'QA1234',
  customer_name: 'Test Customer',
  customer_phone: '09170000001',
  customer_id: PUSH_ON,
  next_due_at: '2026-12-20',
  status: 'scheduled',
  service_slug: 'paint-maintenance',
  branch_slug: 'bacoor',
  program_key: null,
  last_notified_at: null,
  ...over,
})

before(async () => {
  for (const k of ENV_KEYS) saved[k] = process.env[k]
  fake = await startFakeBackend({ tables: {} })
  assert.match(fake.url, /^http:\/\/127\.0\.0\.1:\d+$/)
  process.env.SUPABASE_URL = fake.url
  process.env.VITE_SUPABASE_URL = fake.url
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-key'
  delete process.env.VAPID_PUBLIC_KEY
  delete process.env.VAPID_PRIVATE_KEY
  db = createClient(fake.url, 'fake-service-key', { auth: { persistSession: false, autoRefreshToken: false } })
  ;({ sendPaintMaintenanceReminder } = await import('../server/paintMaintenanceNotify.mjs'))
  ;({ runMaintenanceReminders } = await import('../server/maintenanceReminders.mjs'))
})

after(async () => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k]
    else process.env[k] = saved[k]
  }
  await fake?.close()
})

beforeEach(() => {
  fake.reset()
  fake.state.tables.customers = [
    { id: PUSH_ON, notify_push: true, notify_sms: true, is_disabled: false, is_archived: false },
    { id: PUSH_OFF, notify_push: false, notify_sms: true, is_disabled: false, is_archived: false },
  ]
  fake.state.tables.app_settings = []
  fake.state.tables.push_subscriptions = []
  fake.state.tables.notification_settings = []
  fake.state.tables.services = [{ id: 'svc-pm', slug: 'paint-maintenance', name: 'Paint Maintenance' }]
})

const stored = (id) => fake.table('vehicle_maintenance_schedules').find((r) => r.id === id)
const inbox = (userId) => fake.table('user_notifications').filter((r) => r.user_id === userId)

describe('a paint-maintenance reminder', () => {
  it('reaches a customer with app notifications on: inbox notice written, car marked reminded', async () => {
    fake.state.tables.vehicle_maintenance_schedules = [schedule()]
    const result = await sendPaintMaintenanceReminder({ db, row: schedule(), settings: [], servicesBySlug: null })
    assert.equal(inbox(PUSH_ON).length, 1)
    assert.equal(inbox(PUSH_ON)[0].kind, 'maintenance_reminder')
    assert.equal(result.delivered, true)
    assert.ok(stored('sch-1').last_notified_at, 'marked reminded')
  })

  it('does NOT mark the car reminded when the customer turned notifications off and nothing was sent', async () => {
    const row = schedule({ customer_id: PUSH_OFF, customer_phone: null })
    fake.state.tables.vehicle_maintenance_schedules = [row]
    const result = await sendPaintMaintenanceReminder({ db, row, settings: [], servicesBySlug: null })
    assert.equal(inbox(PUSH_OFF).length, 0)
    assert.equal(result.delivered, false)
    assert.equal(result.reason, 'muted')
    assert.equal(stored('sch-1').last_notified_at, null, 'still due: the owner sees it was not reminded')
  })

  it('does NOT mark the car reminded when the schedule has no customer account to notify', async () => {
    const row = schedule({ customer_id: null, customer_phone: null })
    fake.state.tables.vehicle_maintenance_schedules = [row]
    const result = await sendPaintMaintenanceReminder({ db, row, settings: [], servicesBySlug: null })
    assert.equal(result.delivered, false)
    assert.equal(result.reason, 'no_customer_account')
    assert.equal(stored('sch-1').last_notified_at, null)
  })
})

/** Stands in for BusyBee: records every text and answers like busybeeSendSms. */
function fakeSms(answer = { ok: true, status: 'sent', providerResponse: 'fake-ok' }) {
  const sent = []
  const send = async (args) => { sent.push(args); return answer }
  return { sent, send }
}
const smsLog = () => fake.table('sms_events').filter((r) => r.event_type === 'maintenance_reminder')

// D-041 (owner rule, 28 Dec 2026): when the app notice and push reach no one, the reminder goes by SMS.
describe('a paint-maintenance reminder by SMS (D-041)', () => {
  it('texts a customer who turned app notices off, and only then marks the car reminded', async () => {
    const row = schedule({ customer_id: PUSH_OFF })
    fake.state.tables.vehicle_maintenance_schedules = [row]
    const sms = fakeSms()
    const result = await sendPaintMaintenanceReminder({ db, row, settings: [], sendSms: sms.send })
    assert.equal(sms.sent.length, 1)
    assert.equal(sms.sent[0].phone, '09170000001')
    assert.match(sms.sent[0].message, /^Hakum: /)
    assert.match(sms.sent[0].message, /QA1234/)
    assert.match(sms.sent[0].message, /paint maintenance/i)
    assert.ok(sms.sent[0].message.length <= 160, `one SMS part: ${sms.sent[0].message.length} chars`)
    assert.equal(result.delivered, true)
    assert.ok(stored('sch-1').last_notified_at, 'marked reminded')
    assert.deepEqual(smsLog().map((r) => [r.phone, r.status, r.customer_id]), [['09170000001', 'sent', PUSH_OFF]])
  })

  it('texts a walk-in car with no account', async () => {
    const row = schedule({ customer_id: null, customer_name: 'Walk-in' })
    fake.state.tables.vehicle_maintenance_schedules = [row]
    const sms = fakeSms()
    const result = await sendPaintMaintenanceReminder({ db, row, settings: [], sendSms: sms.send })
    assert.equal(sms.sent.length, 1)
    assert.doesNotMatch(sms.sent[0].message, /Walk-in/, 'no "Hi Walk-in"')
    assert.equal(result.delivered, true)
  })

  it('does not text a customer the app already reached (no double reminder)', async () => {
    const row = schedule()
    fake.state.tables.vehicle_maintenance_schedules = [row]
    const sms = fakeSms()
    const result = await sendPaintMaintenanceReminder({ db, row, settings: [], sendSms: sms.send })
    assert.equal(sms.sent.length, 0)
    assert.equal(result.delivered, true)
  })

  it('does not text a customer who turned SMS off', async () => {
    fake.state.tables.customers.push({ id: '33333333-3333-4333-8333-333333333333', notify_push: false, notify_sms: false, is_disabled: false, is_archived: false })
    const row = schedule({ customer_id: '33333333-3333-4333-8333-333333333333' })
    fake.state.tables.vehicle_maintenance_schedules = [row]
    const sms = fakeSms()
    const result = await sendPaintMaintenanceReminder({ db, row, settings: [], sendSms: sms.send })
    assert.equal(sms.sent.length, 0)
    assert.equal(result.delivered, false)
    assert.equal(result.reason, 'muted')
  })

  it('does not text when the shop turned SMS off', async () => {
    fake.state.tables.app_settings = [{ key: 'sms_notifications', value: { enabled: false } }]
    const row = schedule({ customer_id: PUSH_OFF })
    fake.state.tables.vehicle_maintenance_schedules = [row]
    const sms = fakeSms()
    const result = await sendPaintMaintenanceReminder({ db, row, settings: [], sendSms: sms.send })
    assert.equal(sms.sent.length, 0)
    assert.equal(result.delivered, false)
    assert.equal(stored('sch-1').last_notified_at, null)
  })

  it('does not mark the car reminded when the text failed, and logs the failure', async () => {
    const row = schedule({ customer_id: PUSH_OFF })
    fake.state.tables.vehicle_maintenance_schedules = [row]
    const sms = fakeSms({ ok: false, status: 'failed', providerResponse: 'Invalid phone' })
    const result = await sendPaintMaintenanceReminder({ db, row, settings: [], sendSms: sms.send })
    assert.equal(result.delivered, false)
    assert.equal(result.reason, 'sms_failed')
    assert.equal(stored('sch-1').last_notified_at, null)
    assert.deepEqual(smsLog().map((r) => r.status), ['failed'])
  })
})

describe('the daily reminder job', () => {
  it('reaches app users in the app and everyone else by SMS', async () => {
    fake.state.tables.vehicle_maintenance_schedules = [
      schedule({ id: 'a', customer_id: PUSH_ON }),
      schedule({ id: 'b', customer_id: PUSH_OFF, customer_phone: '09170000002' }),
      schedule({ id: 'c', customer_id: null, customer_phone: '09170000003' }),
      schedule({ id: 'd', customer_id: null, customer_phone: null }),
    ]
    const sms = fakeSms()
    const out = await runMaintenanceReminders(db, NOON_MANILA, { sendSms: sms.send })
    assert.deepEqual(sms.sent.map((m) => m.phone), ['09170000002', '09170000003'])
    assert.equal(out.due, 4)
    assert.equal(out.reached, 3)
    assert.equal(out.unreached, 1)
    assert.equal(out.bySms, 2)
    assert.equal(stored('d').last_notified_at, null)
  })

  it('reports how many due cars could not be reached, instead of counting them as done', async () => {
    fake.state.tables.vehicle_maintenance_schedules = [
      schedule({ id: 'a', customer_id: PUSH_ON }),
      schedule({ id: 'b', customer_id: PUSH_OFF }),
      schedule({ id: 'c', customer_id: null }),
    ]
    const out = await runMaintenanceReminders(db, NOON_MANILA, { sendSms: fakeSms({ ok: false, status: 'skipped', providerResponse: 'not configured' }).send })
    assert.equal(out.due, 3)
    assert.equal(out.reached, 1)
    assert.equal(out.unreached, 2)
    assert.ok(stored('a').last_notified_at)
    assert.equal(stored('b').last_notified_at, null)
    assert.equal(stored('c').last_notified_at, null)
  })
})
