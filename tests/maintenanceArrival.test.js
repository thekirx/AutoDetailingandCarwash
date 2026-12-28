/**
 * Detailing board → Maintenance → Arrive: the enrolled car is at the shop, so it becomes one waiting
 * Paint Maintenance ticket. Runs the real handler logic against the in-memory fake database.
 * (Before 24 Dec this was only checked by the old live script scripts/e2e-maintenance-arrive.mjs.)
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { startFakeBackend } from './helpers/fakeBackend.js'

let fake
let db
let processArrival

const SERVICE = {
  id: 'svc-paint-maint',
  slug: 'paint-maintenance',
  is_active: true,
  is_archived: false,
  price_minor: 150000,
  // Prices are stored per pricing size; an SUV is priced as `large`.
  service_size_prices: [{ size_slug: 'medium', price_minor: 150000 }, { size_slug: 'large', price_minor: 180000 }],
}
const VEHICLE = { id: 'veh-1', customer_id: 'cus-1', plate_number: 'QA 1234', normalized_plate_number: 'QA1234', vehicle_make: 'Toyota', vehicle_model: 'Fortuner', vehicle_type: 'suv' }
const CUSTOMER = { id: 'cus-1', full_name: 'Test Customer', phone: '09170000001' }
const schedule = (over = {}) => ({
  id: 'sch-1',
  vehicle_id: 'veh-1',
  customer_id: 'cus-1',
  plate_number: 'QA 1234',
  plate_normalized: 'QA1234',
  customer_phone: '09170000001',
  customer_name: 'Test Customer',
  branch_slug: 'bacoor',
  status: 'scheduled',
  ...over,
})
const tlBacoor = { id: 'tl-1', role: 'team_lead', branch_slug: 'bacoor', branch_slugs: ['bacoor'] }
const tlBatangas = { id: 'tl-2', role: 'team_lead', branch_slug: 'batangas', branch_slugs: ['batangas'] }

let told
const notify = async (booking, status) => {
  told.push({ id: booking.id, status })
  return { ok: true }
}
const bookings = () => fake.state.tables.bookings || []

before(async () => {
  fake = await startFakeBackend({ tables: {} })
  db = createClient(fake.url, 'fake-service-key', { auth: { persistSession: false, autoRefreshToken: false } })
  ;({ processArrival } = await import('../server/maintenanceSchedulesApi.mjs'))
})
after(async () => fake?.close())
beforeEach(() => {
  told = []
  fake.state.tables = { services: [{ ...SERVICE }], vehicles: [{ ...VEHICLE }], customers: [{ ...CUSTOMER }], bookings: [] }
})

describe('maintenance Arrive', () => {
  it('makes one waiting Paint Maintenance ticket at the branch, priced by the car size, and tells the customer once', async () => {
    const out = await processArrival(db, tlBacoor, schedule(), {}, notify)
    assert.equal(out.status, 200, JSON.stringify(out.body))
    assert.equal(bookings().length, 1)
    const b = bookings()[0]
    assert.equal(b.status, 'waiting')
    assert.equal(b.branch, 'bacoor')
    assert.equal(b.service_id, SERVICE.id)
    assert.equal(b.vehicle_plate, 'QA 1234')
    assert.equal(b.price_minor, 180000, 'SUV is charged the large price')
    assert.deepEqual(told.map((t) => t.status), ['waiting'])
  })

  it('refuses a second ticket while the car is still open on the board', async () => {
    fake.state.tables.bookings.push({ id: 'b-open', service_id: SERVICE.id, vehicle_plate: 'QA1234', status: 'in_progress', branch: 'bacoor', is_archived: false })
    const out = await processArrival(db, tlBacoor, schedule(), {}, notify)
    assert.equal(out.status, 409)
    assert.match(out.body.error, /already on the Bookings board/)
    assert.equal(bookings().length, 1)
    assert.equal(told.length, 0)
  })

  it('does not count a finished earlier visit as open', async () => {
    fake.state.tables.bookings.push({ id: 'b-done', service_id: SERVICE.id, vehicle_plate: 'QA1234', status: 'completed', branch: 'bacoor', is_archived: false })
    const out = await processArrival(db, tlBacoor, schedule(), {}, notify)
    assert.equal(out.status, 200, JSON.stringify(out.body))
    assert.equal(bookings().filter((b) => b.status === 'waiting').length, 1)
  })

  it('refuses a Team Lead of another branch', async () => {
    const out = await processArrival(db, tlBatangas, schedule(), {}, notify)
    assert.equal(out.status, 403)
    assert.equal(bookings().length, 0)
  })

  it('says to use New booking when no phone is on file anywhere', async () => {
    fake.state.tables.customers = [{ ...CUSTOMER, phone: null }]
    const out = await processArrival(db, tlBacoor, schedule({ customer_phone: null }), {}, notify)
    assert.equal(out.status, 400)
    assert.match(out.body.error, /No phone on file/)
    assert.equal(bookings().length, 0)
  })

  it('still creates the ticket when the customer message fails', async () => {
    const out = await processArrival(db, tlBacoor, schedule(), {}, async () => {
      throw new Error('sms down')
    })
    assert.equal(out.status, 200)
    assert.equal(bookings().length, 1)
    assert.match(out.body.notify.error, /sms down/)
  })

  // Found live 24 Dec: production retired "Paint Maintenance" (paint-maintenance, archived) and sells
  // "Ceramic Paint Maintenance" (ceramic-paint-maintenance). Arrive kept using the retired one, so the
  // booking window could not show its service (a raw id) and POS would sell a retired service.
  describe('which service a maintenance visit uses', () => {
    const RETIRED = { ...SERVICE, is_active: false, is_archived: true }
    const LIVE = { id: 'svc-ceramic-maint', slug: 'ceramic-paint-maintenance', is_active: true, is_archived: false, price_minor: 250000, service_size_prices: [{ size_slug: 'medium', price_minor: 250000 }, { size_slug: 'large', price_minor: 300000 }] }

    it("uses the shop's live maintenance service, not the retired one", async () => {
      fake.state.tables.services = [{ ...RETIRED }, { ...LIVE }]
      const out = await processArrival(db, tlBacoor, schedule(), {}, notify)
      assert.equal(out.status, 200, JSON.stringify(out.body))
      assert.equal(bookings()[0].service_id, LIVE.id)
      assert.equal(bookings()[0].price_minor, 300000, 'priced from the live service for an SUV')
    })

    it('still refuses a second ticket when the car is open on the retired service', async () => {
      fake.state.tables.services = [{ ...RETIRED }, { ...LIVE }]
      fake.state.tables.bookings.push({ id: 'b-old', service_id: RETIRED.id, vehicle_plate: 'QA1234', status: 'waiting', branch: 'bacoor', is_archived: false })
      const out = await processArrival(db, tlBacoor, schedule(), {}, notify)
      assert.equal(out.status, 409)
      assert.equal(bookings().length, 1)
    })

    it('says so when no maintenance service is on sale, and creates nothing', async () => {
      fake.state.tables.services = [{ ...RETIRED }]
      const out = await processArrival(db, tlBacoor, schedule(), {}, notify)
      assert.equal(out.status, 400)
      assert.match(out.body.error, /missing from the service catalog/)
      assert.equal(bookings().length, 0)
      assert.equal(told.length, 0)
    })
  })
})
