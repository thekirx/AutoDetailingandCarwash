// Server handlers that had no unit test (31 Dec scan), run against the in-memory fake Supabase:
//  - public plate lookup: anyone may call it, so it must never give out who owns a car;
//  - referral staff list: public names for "who referred you", with no contact details;
//  - referral program settings: only the Owner or an assistant owner may read or change them.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { startFakeBackend } from './helpers/fakeBackend.js'

const ENV_KEYS = ['SUPABASE_URL', 'VITE_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
const saved = {}
let fake
let handlePublicPlateLookup, handleReferralStaffRequest, listReferralStaff, handleReferralProgramRequest

before(async () => {
  for (const k of ENV_KEYS) saved[k] = process.env[k]
  fake = await startFakeBackend({
    tokens: { 'tok-owner': 'u-owner', 'tok-asa': 'u-asa', 'tok-tl': 'u-tl', 'tok-gone': 'u-gone' },
    rpcs: { referral_program_settings: () => [{ friend_points: 150, discount_rate: 0.1 }] },
  })
  process.env.SUPABASE_URL = fake.url
  process.env.VITE_SUPABASE_URL = fake.url
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-key'
  ;({ handlePublicPlateLookup } = await import('../server/publicPlateLookup.mjs'))
  ;({ handleReferralStaffRequest, listReferralStaff } = await import('../server/referralStaff.mjs'))
  ;({ handleReferralProgramRequest } = await import('../server/referralProgram.mjs'))
})

after(async () => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k]
    else process.env[k] = saved[k]
  }
  await fake?.close()
})

let ipSeq = 0
function call(handler, { method = 'GET', url = '/', token, body, ip } = {}) {
  const req = { method, url, headers: { 'x-forwarded-for': ip || `10.0.0.${++ipSeq}`, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body }
  return new Promise((resolve) => {
    const headers = {}
    const res = {
      statusCode: 200,
      setHeader: (k, v) => { headers[k.toLowerCase()] = v },
      end: (text = '') => resolve({ status: res.statusCode, headers, body: text ? JSON.parse(text) : null }),
    }
    handler(req, res)
  })
}

beforeEach(() => {
  fake.reset()
  fake.state.tables.vehicles = [
    { normalized_plate_number: 'NBC1234', vehicle_make: 'Toyota', vehicle_model: 'Vios', vehicle_type: 'sedan', vehicle_year: 2019, color: 'White', is_archived: false,
      customer_id: 'cust-1', customer_phone: '09170000000', owner_name: 'Private Person', updated_at: '2026-12-01T00:00:00Z' },
    { normalized_plate_number: 'OLD9999', vehicle_make: 'Honda', vehicle_model: 'Civic', vehicle_type: 'sedan', is_archived: true, updated_at: '2026-01-01T00:00:00Z' },
  ]
  fake.state.tables.staff_profiles = [
    { id: 'u-owner', full_name: 'Owner', role: 'BossMich', branch_slug: null, is_active: true, is_archived: false, phone: '0917', email: 'o@x' },
    { id: 'u-asa', full_name: 'Assistant', role: 'assistant_super_admin', branch_slug: null, is_active: true, is_archived: false },
    { id: 'u-tl', full_name: 'Tess Lead', role: 'team_lead', branch_slug: 'bacoor', is_active: true, is_archived: false, phone: '0918', email: 't@x' },
    { id: 'u-crew', full_name: 'Carl Crew', role: 'staff', branch_slug: 'imus', is_active: true, is_archived: false, phone: '0919' },
    { id: 'u-ba', full_name: 'Bea Admin', role: 'admin', branch_slug: 'bacoor', is_active: true, is_archived: false },
    { id: 'u-left', full_name: 'Left Already', role: 'staff', branch_slug: 'imus', is_active: false, is_archived: false },
    { id: 'u-inv', full_name: 'Ivan Investor', role: 'investor', branch_slug: 'imus', is_active: true, is_archived: false },
    { id: 'u-gone', full_name: 'Gone Owner', role: 'BossMich', is_active: false, is_archived: true },
  ]
  fake.state.tables.branches = [{ slug: 'bacoor', name: 'Bacoor' }, { slug: 'imus', name: 'Imus' }]
  fake.state.tables.app_settings = []
})

describe('public plate lookup (anyone may call it)', () => {
  it('gives the car, never the owner', async () => {
    const r = await call(handlePublicPlateLookup, { url: '/api/plate?plate=nbc-1234' })
    assert.equal(r.status, 200)
    assert.deepEqual(r.body, { found: true, vehicle_make: 'Toyota', vehicle_model: 'Vios', vehicle_type: 'sedan', vehicle_year: '2019', vehicle_color: 'White' })
    assert.equal(JSON.stringify(r.body).includes('0917'), false)
    assert.equal(JSON.stringify(r.body).includes('Private'), false)
  })

  it('reads full-width letters from phone keyboards (D-009)', async () => {
    const r = await call(handlePublicPlateLookup, { url: `/api/plate?plate=${encodeURIComponent('ＮＢＣ１２３４')}` })
    assert.equal(r.body.found, true)
  })

  it('an archived car or an unknown plate is simply not found', async () => {
    assert.deepEqual((await call(handlePublicPlateLookup, { url: '/api/plate?plate=OLD9999' })).body, { found: false })
    assert.deepEqual((await call(handlePublicPlateLookup, { url: '/api/plate?plate=ZZZ0001' })).body, { found: false })
  })

  it('a too-short plate is refused without asking the database', async () => {
    const before = fake.state.requests.length
    assert.deepEqual((await call(handlePublicPlateLookup, { url: '/api/plate?plate=AB' })).body, { found: false })
    assert.equal(fake.state.requests.length, before)
  })

  it('only GET is allowed, and one address is slowed after 30 tries a minute', async () => {
    assert.equal((await call(handlePublicPlateLookup, { method: 'POST', url: '/api/plate' })).status, 405)
    let last
    for (let i = 0; i < 31; i += 1) last = await call(handlePublicPlateLookup, { url: '/api/plate?plate=AB', ip: '10.9.9.9' })
    assert.equal(last.status, 429)
  })
})

describe('referral staff list (public "who referred you")', () => {
  it('lists active floor staff and branch admins with their branch, and no contact details', async () => {
    const staff = await listReferralStaff((await import('../server/supabaseAdmin.mjs')).adminClient())
    assert.deepEqual(staff.map((s) => s.label).sort(), ['Bea Admin · Bacoor · Admin', 'Carl Crew · Imus', 'Tess Lead · Bacoor'])
    for (const s of staff) assert.deepEqual(Object.keys(s).sort(), ['full_name', 'id', 'label', 'role'])
  })

  it('answers GET only', async () => {
    assert.equal((await call(handleReferralStaffRequest, { method: 'POST' })).status, 405)
    const r = await call(handleReferralStaffRequest)
    assert.equal(r.status, 200)
    assert.equal(r.body.staff.length, 3)
  })
})

describe('referral program settings (Owner and assistant owner only)', () => {
  it('needs a sign-in', async () => {
    assert.equal((await call(handleReferralProgramRequest)).status, 401)
    assert.equal((await call(handleReferralProgramRequest, { token: 'not-a-token' })).status, 401)
  })

  it('refuses a Team Lead and a deactivated owner account', async () => {
    assert.equal((await call(handleReferralProgramRequest, { token: 'tok-tl' })).status, 403)
    assert.equal((await call(handleReferralProgramRequest, { token: 'tok-gone' })).status, 403)
  })

  it('an assistant owner reads the current program', async () => {
    const r = await call(handleReferralProgramRequest, { token: 'tok-asa' })
    assert.equal(r.status, 200)
    assert.deepEqual(r.body.program, { friend_points: 150, discount_rate: 0.1 })
  })

  it('the Owner saves it, clamped to sane values', async () => {
    const r = await call(handleReferralProgramRequest, { method: 'POST', token: 'tok-owner', body: { friend_points: 250.7, discount_percent: 150 } })
    assert.equal(r.status, 200)
    assert.deepEqual(r.body.program, { friend_points: 250, discount_rate: 1 })
    const row = fake.table('app_settings').find((x) => x.key === 'referral_program')
    assert.deepEqual(row.value, { friend_points: 250, discount_rate: 1 })
  })
})

describe('detailing booking intake (/book and smart forms)', () => {
  let intake
  before(async () => { intake = await import('../server/detailingBookingIntake.mjs') })
  const service = { price_minor: 99900, service_size_prices: [{ size_slug: 'small', price_minor: 150000 }, { size_slug: 'medium', price_minor: 180000 }, { size_slug: 'large', price_minor: 220000 }] }

  it('prices by the size the customer picked', () => {
    assert.deepEqual(intake.computeServiceSizePricing({ service, vehicleType: 'Large' }), { pricingSlug: 'large', priceMinor: 220000 })
  })

  it('a body type that is not a size uses the catalog size, then the car model, then medium', () => {
    assert.equal(intake.computeServiceSizePricing({ service, vehicleType: 'sedan', catalogSize: 'small' }).priceMinor, 150000)
    assert.equal(intake.computeServiceSizePricing({ service, vehicleType: 'suv', vehicleMake: 'Toyota', vehicleModel: 'Fortuner' }).priceMinor, 220000)
    assert.equal(intake.computeServiceSizePricing({ service, vehicleType: 'suv', vehicleMake: 'Unknown', vehicleModel: 'Thing' }).pricingSlug, 'medium')
  })

  it('a size with no price falls back to medium, then the service price', () => {
    assert.equal(intake.computeServiceSizePricing({ service, vehicleType: 'extra_large' }).priceMinor, 180000)
    assert.equal(intake.computeServiceSizePricing({ service: { price_minor: 99900 }, vehicleType: 'small' }).priceMinor, 99900)
  })

  it('attaches a booking to the signed-in person only when they are a customer, never staff', async () => {
    const db = (await import('../server/supabaseAdmin.mjs')).adminClient()
    fake.state.tokens['tok-cust'] = 'cust-9'
    fake.state.tables.customers = [{ id: 'cust-9', role: 'customer' }, { id: 'u-tl', role: 'staff' }]
    assert.equal(await intake.resolveOptionalCustomerId(db, 'tok-cust'), 'cust-9')
    assert.equal(await intake.resolveOptionalCustomerId(db, 'tok-tl'), null)
    assert.equal(await intake.resolveOptionalCustomerId(db, 'not-a-token'), null)
    assert.equal(await intake.resolveOptionalCustomerId(db, ''), null)
    delete fake.state.tokens['tok-cust']
  })

  it('saves the booking, holds the voucher, and a failed text does not undo the booking', async () => {
    const db = (await import('../server/supabaseAdmin.mjs')).adminClient()
    fake.state.tables.bookings = []
    fake.state.tables.promo_voucher_redemptions = []
    const out = await intake.insertBookingPlaceholderAndNotify({
      db,
      insertRow: { id: 'bk-1', status: 'pending', branch: 'bacoor', customer_phone: '09170000000' },
      appliedVoucher: { id: 'v-1' },
      promoDiscountMinor: 5000,
      customerId: 'cust-9',
      notifyBooking: async () => { throw new Error('texting is down') },
    })
    assert.equal(out.booking.id, 'bk-1')
    assert.deepEqual(out.notify, { error: 'texting is down' })
    assert.equal(fake.table('bookings').length, 1)
    assert.deepEqual(fake.table('promo_voucher_redemptions').map((r) => [r.voucher_id, r.booking_id, r.customer_id, r.discount_minor, r.consumed_at]), [['v-1', 'bk-1', 'cust-9', 5000, null]])
  })
})
