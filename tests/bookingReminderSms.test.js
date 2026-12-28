/**
 * B-004 (owner decision, 28 Dec 2026: same rule as maintenance, D-041): a detailing booking reminder
 * (7, 3 and 1 day before) goes to the app first. When the app reaches no one (no account, or notices
 * off), one text goes instead. A reminder is a customer reminder, which the SMS policy allows.
 *
 * Runs the real server code against the local fake of Supabase (127.0.0.1 only); BusyBee is a stand-in.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { startFakeBackend } from './helpers/fakeBackend.js'

const ENV_KEYS = ['SUPABASE_URL', 'VITE_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']
const saved = {}
let fake
let db
let runDetailingBookingReminders
let buildBookingReminderSms

const APP_ON = '11111111-1111-4111-8111-111111111111'
const APP_OFF = '22222222-2222-4222-8222-222222222222'
const TODAY = '2026-12-28'

const booking = (over = {}) => ({
  id: 'b-1',
  customer_id: APP_ON,
  customer_name: 'Ana Reyes',
  customer_phone: '09170000001',
  vehicle_make: 'Toyota',
  vehicle_model: 'Veloz',
  vehicle_plate: 'DB4135',
  scheduled_start: '2026-12-29T10:00:00+08:00', // tomorrow: the 1-day reminder
  status: 'confirmed',
  branch: 'bacoor',
  service_id: 's-1',
  is_archived: false,
  services: { name: 'Ceramic Coating', slug: 'ceramic-coating', pay_category: 'detailing' },
  assigned_staff_id: null,
  ...over,
})

before(async () => {
  for (const k of ENV_KEYS) saved[k] = process.env[k]
  fake = await startFakeBackend({ tables: {} })
  process.env.SUPABASE_URL = fake.url
  process.env.VITE_SUPABASE_URL = fake.url
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-key'
  delete process.env.VAPID_PUBLIC_KEY
  delete process.env.VAPID_PRIVATE_KEY
  db = createClient(fake.url, 'fake-service-key', { auth: { persistSession: false, autoRefreshToken: false } })
  ;({ runDetailingBookingReminders } = await import('../server/bookingReminders.mjs'))
  ;({ buildBookingReminderSms } = await import('../server/bookingReminders.mjs'))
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
    { id: APP_ON, notify_push: true, notify_sms: true, is_disabled: false, is_archived: false },
    { id: APP_OFF, notify_push: false, notify_sms: true, is_disabled: false, is_archived: false },
  ]
  fake.state.tables.app_settings = []
  fake.state.tables.push_subscriptions = []
  fake.state.tables.notification_settings = []
  fake.state.tables.sms_events = []
  fake.state.tables.user_notifications = []
})

function fakeSms(answer = { ok: true, status: 'sent', providerResponse: 'fake-ok' }) {
  const sent = []
  return { sent, send: async (args) => { sent.push(args); return answer } }
}
const events = () => fake.table('sms_events').filter((r) => /^booking_remind_/.test(r.event_type))

describe('a detailing booking reminder (B-004)', () => {
  it('reaches a customer with app notices on through the app, and sends no text', async () => {
    fake.state.tables.bookings = [booking()]
    const sms = fakeSms()
    const res = await runDetailingBookingReminders(db, TODAY, { sendSms: sms.send })
    assert.equal(res.sent, 1)
    assert.equal(sms.sent.length, 0, 'the app reached them, so no text')
    assert.equal(fake.table('user_notifications').filter((r) => r.user_id === APP_ON).length, 1)
    assert.equal(events()[0].status, 'skipped')
  })

  it('texts a customer who turned app notices off, once, with a plain one-part message', async () => {
    fake.state.tables.bookings = [booking({ customer_id: APP_OFF })]
    const sms = fakeSms()
    const res = await runDetailingBookingReminders(db, TODAY, { sendSms: sms.send })
    assert.equal(sms.sent.length, 1)
    assert.equal(sms.sent[0].phone, '09170000001')
    assert.match(sms.sent[0].message, /^Hakum: /)
    assert.match(sms.sent[0].message, /Ceramic Coating/)
    assert.match(sms.sent[0].message, /tomorrow/)
    assert.ok(sms.sent[0].message.length <= 160, `one SMS part: ${sms.sent[0].message.length}`)
    assert.match(sms.sent[0].message, /^[\x20-\x7E]+$/, 'plain characters only (no dashes or emoji that split the text)')
    assert.equal(fake.table('user_notifications').length, 0, 'muted: nothing in their inbox')
    assert.equal(events()[0].status, 'sent')
    assert.equal(res.rows[0].smsStatus, 'sent')
  })

  it('texts a guest who has no account, at the number on the booking', async () => {
    fake.state.tables.bookings = [booking({ customer_id: null, customer_name: 'Guest' })]
    const sms = fakeSms()
    await runDetailingBookingReminders(db, TODAY, { sendSms: sms.send })
    assert.equal(sms.sent.length, 1)
  })

  it('does not text when the shop-wide SMS switch is off, and says why', async () => {
    fake.state.tables.bookings = [booking({ customer_id: null })]
    fake.state.tables.app_settings = [{ key: 'sms_notifications', value: { enabled: false } }]
    const sms = fakeSms()
    const res = await runDetailingBookingReminders(db, TODAY, { sendSms: sms.send })
    assert.equal(sms.sent.length, 0)
    assert.equal(events()[0].status, 'skipped')
    assert.equal(events()[0].provider_response, 'sms_off')
    assert.equal(res.rows[0].smsStatus, 'skipped')
  })

  it('does not text a customer who opted out of texts', async () => {
    fake.state.tables.customers = [{ id: APP_OFF, notify_push: false, notify_sms: false, is_disabled: false, is_archived: false }]
    fake.state.tables.bookings = [booking({ customer_id: APP_OFF })]
    const sms = fakeSms()
    await runDetailingBookingReminders(db, TODAY, { sendSms: sms.send })
    assert.equal(sms.sent.length, 0)
    assert.equal(events()[0].provider_response, 'sms_opted_out')
  })

  it('does not text a booking with no phone number', async () => {
    fake.state.tables.bookings = [booking({ customer_id: null, customer_phone: '' })]
    const sms = fakeSms()
    await runDetailingBookingReminders(db, TODAY, { sendSms: sms.send })
    assert.equal(sms.sent.length, 0)
    assert.equal(events()[0].provider_response, 'no_phone')
  })

  it('never sends the same reminder twice, but retries one whose text failed', async () => {
    fake.state.tables.bookings = [booking({ customer_id: APP_OFF })]
    const failing = fakeSms({ ok: false, status: 'failed', providerResponse: 'gateway down' })
    await runDetailingBookingReminders(db, TODAY, { sendSms: failing.send })
    assert.equal(events()[0].status, 'failed')
    const ok = fakeSms()
    await runDetailingBookingReminders(db, TODAY, { sendSms: ok.send })
    assert.equal(ok.sent.length, 1, 'a failed text is retried on the next run')
    await runDetailingBookingReminders(db, TODAY, { sendSms: ok.send })
    assert.equal(ok.sent.length, 1, 'a sent reminder is never repeated')
  })
})

describe('buildBookingReminderSms', () => {
  it('says tomorrow for 1 day and "in N days" otherwise, never "Hi Walk-in"', () => {
    const one = buildBookingReminderSms(booking(), 1)
    const three = buildBookingReminderSms(booking({ customer_name: 'Walk-in · DB4135' }), 3)
    assert.match(one, /tomorrow/)
    assert.match(three, /in 3 days/)
    assert.doesNotMatch(three, /Walk-in/i)
  })
})
