/**
 * What does the CUSTOMER actually receive, and what do the staff get, on a shop day?
 *
 * Runs the real `notifyBookingStatus` (the code `/api/notify-booking` calls after every queue
 * change and after payment) against a local fake of Supabase and BusyBee. Nothing leaves this
 * machine: SUPABASE_URL and BUSYBEE_API_BASE_URL point at 127.0.0.1, and the test refuses to run
 * if they do not.
 *
 * Customer channels per visit: SMS (BusyBee), in-app inbox row, web push.
 * Test numbers are fake (0917 000 000x), never a real customer.
 */
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import webpush from 'web-push'
import { startFakeBackend } from './helpers/fakeBackend.js'
import { QUEUE_STATUS_SMS } from '../src/lib/queueStatusSmsTemplates.js'
import { renderQueueStatusSms } from '../src/lib/queueStatusSms.js'

/** Every sentence the rotating pool can produce for this ticket: the SMS must be exactly one of them. */
function possibleLines(status, ticket) {
  const pool = QUEUE_STATUS_SMS[status]
  return new Set(pool.map((_, i) => renderQueueStatusSms(status, ticket, () => (i + 0.5) / pool.length)))
}

const ENV_KEYS = [
  'SUPABASE_URL',
  'VITE_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'BUSYBEE_API_KEY',
  'BUSYBEE_CLIENT_ID',
  'BUSYBEE_API_BASE_URL',
  'BUSYBEE_RELAY_URL',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
]
const savedEnv = {}
let fake
let notifyBookingStatus

const CUSTOMER_ID = '3f2b8a52-6c1e-4d0a-9a55-0a1b2c3d4e5f'
const SUB_ENDPOINT = 'https://127.0.0.1:9/push/customer' // refused instantly: counts as an attempt, reaches nobody

function pushSubscription() {
  const ecdh = crypto.createECDH('prime256v1')
  ecdh.generateKeys()
  return {
    id: 'sub-1',
    user_id: CUSTOMER_ID,
    endpoint: SUB_ENDPOINT,
    p256dh: ecdh.getPublicKey().toString('base64url'),
    auth: crypto.randomBytes(16).toString('base64url'),
    user_agent: 'test',
  }
}

const staff = [
  { id: 'tl-bacoor', role: 'team_lead', branch_slug: 'bacoor', is_active: true },
  { id: 'admin-bacoor', role: 'admin', branch_slug: 'bacoor', is_active: true },
  { id: 'crew-bacoor', role: 'staff', branch_slug: 'bacoor', is_active: true },
  { id: 'tl-other', role: 'team_lead', branch_slug: 'imus', is_active: true },
  { id: 'boss', role: 'BossMich', branch_slug: null, is_active: true },
  { id: 'asa', role: 'assistant_super_admin', branch_slug: null, is_active: true, permission_grants: [] },
  { id: 'opslead', role: 'operations_lead', branch_slug: null, is_active: true },
]

function booking(over = {}) {
  return {
    id: 'bk-1',
    customer_id: CUSTOMER_ID,
    customer_name: 'Joax Cuady',
    customer_phone: '09170000001',
    branch: 'bacoor',
    branch_name: 'Hakum Auto Care Bacoor',
    vehicle_plate: 'TST1234',
    vehicle_make: 'Toyota',
    vehicle_model: 'Veloz',
    service_name: 'Premium Wash',
    status: 'waiting',
    ...over,
  }
}

before(async () => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k]
  fake = await startFakeBackend({
    tables: {
      customers: [{ id: CUSTOMER_ID, notify_sms: true, notify_push: true, is_disabled: false }],
      staff_profiles: staff,
      staff_branch_assignments: [],
      push_subscriptions: [pushSubscription()],
      app_settings: [],
      notification_templates: [],
    },
    users: { [CUSTOMER_ID]: { user_metadata: {} } },
  })
  assert.match(fake.url, /^http:\/\/127\.0\.0\.1:\d+$/)
  const keys = webpush.generateVAPIDKeys()
  process.env.SUPABASE_URL = fake.url
  process.env.VITE_SUPABASE_URL = fake.url
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-key'
  process.env.BUSYBEE_API_KEY = 'fake-key'
  process.env.BUSYBEE_CLIENT_ID = 'fake-client'
  process.env.BUSYBEE_API_BASE_URL = fake.url
  delete process.env.BUSYBEE_RELAY_URL
  process.env.VAPID_PUBLIC_KEY = keys.publicKey
  process.env.VAPID_PRIVATE_KEY = keys.privateKey
  ;({ notifyBookingStatus } = await import('../server/notifyBooking.mjs'))
})

after(async () => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
  await fake?.close()
})

beforeEach(() => {
  fake.reset()
  fake.state.tables.customers = [{ id: CUSTOMER_ID, notify_sms: true, notify_push: true, is_disabled: false }]
  fake.state.tables.app_settings = []
  fake.state.users[CUSTOMER_ID] = { user_metadata: {} }
})

const inboxFor = (id) => fake.table('user_notifications').filter((r) => r.user_id === id)
const smsLog = () => fake.table('sms_events')

describe('customer with an account follows the visit', () => {
  const STEPS = [
    { status: 'waiting', url: '/account/queue' },
    { status: 'in_progress', url: '/account/queue' },
    { status: 'final_checking', url: '/account/queue' },
    { status: 'for_payment', url: '/account/queue' },
    { status: 'completed', url: '/account' },
  ]

  for (const step of STEPS) {
    it(`${step.status}: one SMS to the right number, one inbox row, one push attempt`, async () => {
      const result = await notifyBookingStatus(booking({ status: step.status }), step.status)

      assert.equal(fake.state.sms.length, 1, 'exactly one SMS goes out')
      assert.equal(fake.state.sms[0].mobile, '639170000001', 'the number is normalised to 63…')
      assert.equal(fake.state.sms[0].unicode, false)
      assert.ok(possibleLines(step.status, booking()).has(fake.state.sms[0].message), `unexpected SMS text: ${fake.state.sms[0].message}`)
      assert.ok(fake.state.sms[0].message.length <= 160, `SMS is ${fake.state.sms[0].message.length} chars, over one segment`)
      assert.equal(result.sms.ok, true)
      assert.equal(result.sms.status, 'sent')

      const mine = inboxFor(CUSTOMER_ID)
      assert.equal(mine.length, 1, 'one inbox row for the customer')
      assert.equal(mine[0].url, step.url)
      assert.ok(mine[0].title && mine[0].body)

      assert.equal(result.push.subscriptions, 1, 'the customer device subscription was found')
      assert.equal(result.push.sent + result.push.failed, 1, 'a push was attempted to it')

      const log = smsLog()
      assert.equal(log.length, 1, 'the SMS is logged')
      assert.equal(log[0].status, 'sent')
      assert.equal(log[0].booking_id, 'bk-1')
    })
  }

  it('the greeting uses the first name, the car uses make and model', async () => {
    await notifyBookingStatus(booking({ status: 'in_progress' }), 'in_progress')
    const msg = fake.state.sms[0].message
    assert.ok(!/Joax Cuady/.test(msg), 'never the full legal name')
    assert.ok(/Veloz/.test(msg) || /TST1234/.test(msg), 'names the car')
  })

  it('a service whose name is long is cut to a single-segment SMS', async () => {
    await notifyBookingStatus(
      booking({ status: 'for_payment', service_name: 'Ceramic Coating Premium Plus With Interior Detail And Engine Bay' }),
      'for_payment',
    )
    assert.ok(fake.state.sms[0].message.length <= 160)
  })
})

describe('the shop does not wait on the text (D-113)', () => {
  it('staff bells and the customer app notice are written while BusyBee is still answering', async () => {
    fake.state.smsDelayMs = 700
    const t0 = Date.now()
    const result = await notifyBookingStatus(booking({ status: 'in_progress' }), 'in_progress')
    const took = Date.now() - t0
    assert.equal(result.sms?.status, 'sent', 'the text still goes out')
    const smsAt = fake.state.requests.find((r) => r.path.endsWith('/SendSMS')).at
    const inboxAt = fake.state.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/user_notifications')).map((r) => r.at)
    assert.ok(inboxAt.length >= 2, 'customer notice and staff bells written')
    for (const at of inboxAt) assert.ok(at < smsAt + 700, 'written before BusyBee answered')
    assert.ok(took < 700 + 600, `one wait, not one after another (took ${took} ms)`)
    assert.equal(smsLog()[0].status, 'sent', 'and the text is logged once it answers')
  })

  // D-118: BusyBee's ~5 s is the floor of every status tap, and the text is not what the staff member is waiting for.
  // With deferSms the call returns once the app notice and the staff bells are written; the text finishes in the
  // background (on Vercel through waitUntil) and is still sent and logged exactly once.
  it('deferSms: returns before BusyBee answers, then the text is still sent and logged once', async () => {
    fake.state.smsDelayMs = 700
    let background = null
    const t0 = Date.now()
    const result = await notifyBookingStatus(booking({ status: 'in_progress' }), 'in_progress', { deferSms: true, defer: (p) => { background = p } })
    const took = Date.now() - t0
    assert.ok(took < 450, `the tap is not held by the text (took ${took} ms)`)
    assert.equal(result.smsDeferred, true)
    assert.ok(fake.table('user_notifications').some((r) => r.user_id === 'tl-bacoor'), 'staff bells already written')
    assert.ok(fake.table('user_notifications').some((r) => r.user_id === CUSTOMER_ID), 'customer app notice already written')
    assert.ok(background, 'the text was handed to the background runner')
    await background
    assert.equal(smsLog().length, 1, 'exactly one text logged')
    assert.equal(smsLog()[0].status, 'sent')
  })

  it('deferSms: a text that fails in the background never throws and still logs the failure', async () => {
    fake.state.smsMode = 'http_500'
    let background = null
    await notifyBookingStatus(booking({ status: 'waiting' }), 'waiting', { deferSms: true, defer: (p) => { background = p } })
    await assert.doesNotReject(async () => background)
    assert.equal(smsLog().length, 1)
    assert.notEqual(smsLog()[0].status, 'sent')
  })

  it('deferSms: a booking that will get no text is not reported as "on its way"', async () => {
    let background = null
    const result = await notifyBookingStatus(booking({ status: 'waiting', phone: null, customer_phone: null, customer_id: null }), 'waiting', { deferSms: true, defer: (p) => { background = p } })
    await background
    assert.notEqual(result.smsDeferred, true)
    assert.equal(smsLog().length, 0)
  })

  it('without deferSms nothing changes: the call still waits for the text', async () => {
    fake.state.smsDelayMs = 300
    const result = await notifyBookingStatus(booking({ status: 'in_progress' }), 'in_progress')
    assert.equal(result.sms?.status, 'sent')
    assert.notEqual(result.smsDeferred, true)
  })

  it('a text that fails does not stop the staff bells', async () => {
    fake.state.smsMode = 'http_500'
    await notifyBookingStatus(booking({ status: 'waiting' }), 'waiting')
    assert.ok(fake.table('user_notifications').some((r) => r.user_id === 'tl-bacoor'), 'the Team Lead is still told')
  })
})

describe('who on staff is told when the customer-visible status changes', () => {
  it('waiting: this branch TL and admin, plus Ops Lead; not owner or ASA (B-003), crew, another branch TL, or the customer', async () => {
    await notifyBookingStatus(booking({ status: 'waiting' }), 'waiting')
    const told = new Set(fake.table('user_notifications').map((r) => r.user_id))
    for (const id of ['tl-bacoor', 'admin-bacoor', 'opslead']) assert.ok(told.has(id), `${id} should be told`)
    for (const id of ['crew-bacoor', 'tl-other', 'boss', 'asa']) assert.ok(!told.has(id), `${id} should NOT be told`)
    const staffRows = fake.table('user_notifications').filter((r) => r.user_id !== CUSTOMER_ID)
    assert.ok(staffRows.every((r) => r.url.startsWith('/operations/')), 'staff taps land inside operations')
  })

  it('for_payment: the cashier side is pointed at POS', async () => {
    await notifyBookingStatus(booking({ status: 'for_payment' }), 'for_payment')
    const admin = fake.table('user_notifications').find((r) => r.user_id === 'admin-bacoor')
    assert.ok(admin, 'the Branch Admin hears the car is ready to pay')
    assert.equal(admin.url, '/operations/pos')
  })

  it('a booking with no account customer does not tell the customer row but still tells staff', async () => {
    await notifyBookingStatus(booking({ customer_id: null, status: 'waiting' }), 'waiting')
    assert.equal(inboxFor(CUSTOMER_ID).length, 0)
    assert.ok(inboxFor('tl-bacoor').length >= 1)
  })
})

describe('what the provider receives', () => {
  it('a long service name never puts an ellipsis or dash on the wire (SMS is sent as plain ASCII)', async () => {
    await notifyBookingStatus(
      booking({ status: 'pending', service_name: 'Ceramic Coating Premium Plus With Interior Detail And Engine Bay' }),
      'pending',
    )
    assert.equal(fake.state.sms.length, 1)
    assert.ok(/^[\x20-\x7E]*$/.test(fake.state.sms[0].message), 'ASCII only: ' + fake.state.sms[0].message)
  })
})

describe('walk-ins and missing contact details', () => {
  it('walk-in with a phone but no account: SMS only, no inbox, no push', async () => {
    const result = await notifyBookingStatus(booking({ customer_id: null, customer_name: 'Walk-in', status: 'for_payment' }), 'for_payment')
    assert.equal(fake.state.sms.length, 1)
    assert.equal(inboxFor(CUSTOMER_ID).length, 0)
    assert.equal(result.push, null)
    assert.ok(!/walk-?in/i.test(fake.state.sms[0].message), 'a walk-in label is never read back to the customer')
  })

  it('walk-in with no phone and no account: nothing to send, nothing crashes, staff are still told', async () => {
    const result = await notifyBookingStatus(booking({ customer_id: null, customer_phone: null, customer_name: 'Walk-in', status: 'waiting' }), 'waiting')
    assert.equal(fake.state.sms.length, 0)
    assert.equal(result.sms, null)
    assert.ok(inboxFor('tl-bacoor').length >= 1, 'staff still hear about the new ticket')
  })

  it('a phone written with spaces and +63 is normalised', async () => {
    await notifyBookingStatus(booking({ customer_phone: '+63 917 000 0002', status: 'waiting' }), 'waiting')
    assert.equal(fake.state.sms[0].mobile, '639170000002')
  })

  it('a phone that is not a number is rejected instead of sent', async () => {
    const result = await notifyBookingStatus(booking({ customer_phone: 'n/a', status: 'waiting' }), 'waiting')
    assert.equal(fake.state.sms.length, 0)
    assert.equal(result.sms.ok, false)
  })
})

describe('the customer’s own choices are respected', () => {
  it('SMS muted: no SMS, inbox and push still arrive', async () => {
    fake.state.tables.customers = [{ id: CUSTOMER_ID, notify_sms: false, notify_push: true, is_disabled: false }]
    const result = await notifyBookingStatus(booking({ status: 'for_payment' }), 'for_payment')
    assert.equal(fake.state.sms.length, 0)
    assert.equal(result.sms.status, 'muted')
    assert.equal(inboxFor(CUSTOMER_ID).length, 1)
  })

  it('push muted: SMS arrives, no inbox row', async () => {
    fake.state.tables.customers = [{ id: CUSTOMER_ID, notify_sms: true, notify_push: false, is_disabled: false }]
    const result = await notifyBookingStatus(booking({ status: 'for_payment' }), 'for_payment')
    assert.equal(fake.state.sms.length, 1)
    assert.equal(inboxFor(CUSTOMER_ID).length, 0)
    assert.equal(result.push.status, 'muted')
  })

  it('STOP in the auth profile (sms_opt_in=false): no SMS and the opt-out is logged', async () => {
    fake.state.users[CUSTOMER_ID] = { user_metadata: { sms_opt_in: false } }
    const result = await notifyBookingStatus(booking({ status: 'for_payment' }), 'for_payment')
    assert.equal(fake.state.sms.length, 0)
    assert.equal(result.sms.status, 'opted_out')
    assert.equal(smsLog()[0].status, 'opted_out')
  })

  it('BOTH channels muted: the customer hears nothing, but STAFF STILL GET THE NOTICE (a customer must not silence the shop)', async () => {
    fake.state.tables.customers = [{ id: CUSTOMER_ID, notify_sms: false, notify_push: false, is_disabled: false }]
    await notifyBookingStatus(booking({ status: 'waiting' }), 'waiting')
    assert.equal(fake.state.sms.length, 0)
    assert.equal(inboxFor(CUSTOMER_ID).length, 0)
    assert.ok(inboxFor('tl-bacoor').length >= 1, 'the Team Lead is told about the new ticket')
    assert.ok(inboxFor('admin-bacoor').length >= 1, 'the Branch Admin is told about the new ticket')
  })

  it('a disabled customer account is not contacted, staff are still told', async () => {
    fake.state.tables.customers = [{ id: CUSTOMER_ID, notify_sms: true, notify_push: true, is_disabled: true }]
    await notifyBookingStatus(booking({ status: 'for_payment' }), 'for_payment')
    assert.equal(fake.state.sms.length, 0)
    assert.equal(inboxFor(CUSTOMER_ID).length, 0)
    assert.ok(inboxFor('admin-bacoor').length >= 1)
  })
})

describe('shop-side switches', () => {
  it('SMS switched off by the owner: no SMS, logged as disabled, inbox still arrives', async () => {
    fake.state.tables.app_settings = [{ key: 'sms_notifications', value: { enabled: false } }]
    const result = await notifyBookingStatus(booking({ status: 'for_payment' }), 'for_payment')
    assert.equal(fake.state.sms.length, 0)
    assert.equal(result.sms.status, 'disabled')
    assert.equal(smsLog()[0].status, 'disabled')
    assert.equal(inboxFor(CUSTOMER_ID).length, 1)
  })

  it('merchandise and product tickets never get a status SMS', async () => {
    const result = await notifyBookingStatus(
      booking({ status: 'for_payment', service_name: 'Hakum Cap', services: { name: 'Hakum Cap', slug: 'hakum-cap', pay_category: 'merch', item_type: 'product' } }),
      'for_payment',
    )
    assert.equal(fake.state.sms.length, 0)
    assert.equal(result.sms.status, 'skipped')
  })

  it('a failed QA and the redo pass are silent for customer AND staff; payment after the redo still notifies', async () => {
    assert.deepEqual(await notifyBookingStatus(booking({ status: 'redo' }), 'redo'), { skipped: true, reason: 'redo_silent' })
    assert.deepEqual(await notifyBookingStatus(booking({ status: 'in_progress', redo_at: '2026-12-23T01:00:00Z' }), 'in_progress'), { skipped: true, reason: 'redo_silent' })
    assert.equal(fake.state.sms.length, 0)
    assert.equal(fake.table('user_notifications').length, 0)
    await notifyBookingStatus(booking({ status: 'for_payment', redo_at: '2026-12-23T01:00:00Z' }), 'for_payment')
    assert.equal(fake.state.sms.length, 1)
  })

  it('a status with no customer copy (for_releasing is retired) sends nothing', async () => {
    assert.deepEqual(await notifyBookingStatus(booking({ status: 'for_releasing' }), 'for_releasing'), { skipped: true })
    assert.equal(fake.state.sms.length, 0)
  })
})

describe('when delivery fails the visit must not', () => {
  it('SMS provider refuses (IP not whitelisted): reported and logged as failed, inbox still delivered, no throw', async () => {
    fake.state.smsMode = 'ip_blocked'
    const result = await notifyBookingStatus(booking({ status: 'for_payment' }), 'for_payment')
    assert.equal(result.sms.ok, false)
    assert.equal(result.sms.errorKind, 'unauthorized_ip')
    assert.equal(smsLog()[0].status, 'failed')
    assert.equal(inboxFor(CUSTOMER_ID).length, 1)
  })

  it('SMS provider returns a server error: reported as failed, inbox still delivered, no throw', async () => {
    fake.state.smsMode = 'http_500'
    const result = await notifyBookingStatus(booking({ status: 'for_payment' }), 'for_payment')
    assert.equal(result.sms.ok, false)
    assert.equal(smsLog()[0].status, 'failed')
    assert.equal(inboxFor(CUSTOMER_ID).length, 1)
  })

  it('the customer device is unreachable: counted as failed, the inbox row is still there to read', async () => {
    const result = await notifyBookingStatus(booking({ status: 'for_payment' }), 'for_payment')
    assert.equal(result.push.failed, 1)
    assert.equal(result.push.sent, 0)
    assert.equal(inboxFor(CUSTOMER_ID).length, 1)
  })
})

describe('known behaviour, stated plainly', () => {
  it('calling it twice for the same status sends two SMS (there is no de-duplication)', async () => {
    await notifyBookingStatus(booking({ status: 'for_payment' }), 'for_payment')
    await notifyBookingStatus(booking({ status: 'for_payment' }), 'for_payment')
    // This documents a risk (a double tap or retry texts the customer twice), it does not endorse it.
    assert.equal(fake.state.sms.length, 2)
  })
})
