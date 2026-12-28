/**
 * The paint-maintenance loop, end to end through the real server code and the in-memory database:
 *   ceramic job released → car enrolled, due in 6 months → reminder marks it notified →
 *   Arrive at the shop → one waiting Paint Maintenance ticket → released → the same schedule
 *   restarts its 6-month clock, ready for the next reminder.
 * Before 24 Dec the enrol / reset step (applyPaintMaintenanceOnComplete) was only checked by a
 * text match on its name.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { startFakeBackend } from './helpers/fakeBackend.js'

let fake
let db
let applyPaintMaintenanceOnComplete
let processArrival

const CERAMIC = { id: 'svc-ceramic', slug: 'ceramic-coating', pay_category: 'detailing', name: 'Ceramic Coating', price_minor: 2000000 }
const MAINT = { id: 'svc-maint', slug: 'paint-maintenance', pay_category: 'detailing', name: 'Paint Maintenance', price_minor: 150000, service_size_prices: [{ size_slug: 'medium', price_minor: 150000 }] }
const CUSTOMER = { id: 'cus-1', full_name: 'Maint Customer', phone: '09170000002' }
const VEHICLE = { id: 'veh-1', customer_id: 'cus-1', plate_number: 'QA 2468', normalized_plate_number: 'QA2468', vehicle_make: 'Honda', vehicle_model: 'Civic', vehicle_type: 'sedan' }
const tl = { id: 'tl-1', role: 'team_lead', branch_slug: 'bacoor', branch_slugs: ['bacoor'] }
const schedules = () => fake.state.tables.vehicle_maintenance_schedules || []
const bookings = () => fake.state.tables.bookings || []

const ceramicRelease = (completedAt) => ({
  id: 'b-ceramic', service_id: CERAMIC.id, customer_id: CUSTOMER.id, customer_name: CUSTOMER.full_name, customer_phone: CUSTOMER.phone,
  vehicle_plate: 'QA 2468', branch: 'bacoor', status: 'completed', completed_at: completedAt,
})

before(async () => {
  fake = await startFakeBackend({ tables: {} })
  db = createClient(fake.url, 'fake-service-key', { auth: { persistSession: false, autoRefreshToken: false } })
  ;({ applyPaintMaintenanceOnComplete } = await import('../server/paintMaintenanceSchedule.mjs'))
  ;({ processArrival } = await import('../server/maintenanceSchedulesApi.mjs'))
})
after(async () => fake?.close())
beforeEach(() => {
  fake.state.tables = {
    services: [{ ...CERAMIC }, { ...MAINT }],
    customers: [{ ...CUSTOMER }],
    vehicles: [{ ...VEHICLE }],
    bookings: [],
    vehicle_maintenance_schedules: [],
    notification_settings: [],
  }
})

describe('paint maintenance lifecycle', () => {
  it('a released ceramic job enrols the car once, due 6 months later, on the customer and car', async () => {
    const out = await applyPaintMaintenanceOnComplete(db, ceramicRelease('2026-06-10T09:00:00+08:00'))
    assert.equal(out.ok, true, JSON.stringify(out))
    assert.equal(schedules().length, 1)
    const s = schedules()[0]
    assert.equal(s.status, 'scheduled')
    assert.equal(s.coated_at, '2026-06-10')
    assert.equal(s.next_due_at, '2026-12-10')
    assert.equal(s.customer_id, CUSTOMER.id)
    assert.equal(s.vehicle_id, VEHICLE.id)
    assert.equal(s.branch_slug, 'bacoor')
  })

  it('releasing the same job again does not enrol the car twice', async () => {
    await applyPaintMaintenanceOnComplete(db, ceramicRelease('2026-06-10T09:00:00+08:00'))
    await applyPaintMaintenanceOnComplete(db, ceramicRelease('2026-06-10T09:00:00+08:00'))
    assert.equal(schedules().length, 1)
  })

  it('the shop can set a different interval (notification settings), e.g. 4 months', async () => {
    fake.state.tables.notification_settings = [{ scope: 'whole', service_id: null, branch_slug: null, frequency_months: 4, enabled: true }]
    await applyPaintMaintenanceOnComplete(db, ceramicRelease('2026-06-10T09:00:00+08:00'))
    assert.equal(schedules()[0].next_due_at, '2026-10-10')
  })

  it('a service outside the program enrols nothing', async () => {
    fake.state.tables.services.push({ id: 'svc-wash', slug: 'basic-wash', pay_category: 'carwash', name: 'Basic Wash' })
    const out = await applyPaintMaintenanceOnComplete(db, { ...ceramicRelease('2026-06-10T09:00:00+08:00'), service_id: 'svc-wash' })
    assert.equal(out.reason, 'not_paint_program')
    assert.equal(schedules().length, 0)
  })

  it('reminded → arrives → maintenance released: the same schedule restarts its clock and can be reminded again', async () => {
    await applyPaintMaintenanceOnComplete(db, ceramicRelease('2026-06-10T09:00:00+08:00'))
    // The daily reminder reached the customer.
    Object.assign(schedules()[0], { status: 'notified', last_notified_at: '2026-12-10T08:00:00+08:00' })

    const told = []
    const arrived = await processArrival(db, tl, { ...schedules()[0] }, {}, async (b, st) => { told.push(st); return { ok: true } })
    assert.equal(arrived.status, 200, JSON.stringify(arrived.body))
    assert.equal(bookings().length, 1)
    const ticket = bookings()[0]
    assert.equal(ticket.status, 'waiting')
    assert.equal(ticket.service_id, MAINT.id)
    assert.equal(ticket.customer_id, CUSTOMER.id)
    assert.deepEqual(told, ['waiting'], 'the customer is told once that the car is in')
    assert.equal(schedules()[0].status, 'notified', 'arriving does not close the schedule')

    // The maintenance visit is released two days later.
    const out = await applyPaintMaintenanceOnComplete(db, { ...ticket, status: 'completed', completed_at: '2026-12-12T15:00:00+08:00' })
    assert.equal(out.action, 'reset')
    assert.equal(schedules().length, 1, 'still one schedule for this car')
    const s = schedules()[0]
    assert.equal(s.status, 'scheduled')
    assert.equal(s.last_maintenance_at, '2026-12-12')
    assert.equal(s.next_due_at, '2027-06-12')
    assert.equal(s.last_notified_at, null, 'eligible for the next reminder')
    assert.equal(s.coated_at, '2026-06-10', 'the coating date is kept')
    assert.equal(s.booking_id, ticket.id)
  })
})
