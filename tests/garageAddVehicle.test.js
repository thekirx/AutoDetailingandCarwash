/**
 * The two ways a car gets into the system, and how they meet:
 *  1. the Team Lead types the plate at intake (a walk-in with no contact saves the car with no owner), or
 *  2. the customer adds it in My garage.
 * Until 24 Dec 2026 a customer could not add a car the Team Lead had already saved without an owner:
 * the plate looked free, the insert hit the unique plate index and the customer was told the plate
 * belongs to another account. Runs the real garage code against the in-memory database, which
 * enforces the unique plate index like production.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { startFakeBackend } from './helpers/fakeBackend.js'

let fake
let db
let addGarageVehicle

const ME = 'cust-me'
const OTHER = 'cust-other'
const car = (over = {}) => ({
  id: 'veh-1',
  customer_id: null,
  plate_number: 'QA 1234',
  normalized_plate_number: 'QA1234',
  vehicle_make: 'Toyota',
  vehicle_model: 'Vios',
  vehicle_type: 'sedan',
  color: null,
  is_archived: false,
  last_branch: 'bacoor',
  ...over,
})
const vehicles = () => fake.state.tables.vehicles

before(async () => {
  fake = await startFakeBackend({ tables: {}, unique: { vehicles: ['normalized_plate_number'] } })
  db = createClient(fake.url, 'fake-service-key', { auth: { persistSession: false, autoRefreshToken: false } })
  ;({ addGarageVehicle } = await import('../server/customerPortal.mjs'))
})
after(async () => fake?.close())
beforeEach(() => {
  fake.state.tables = { vehicles: [] }
})

describe('My garage → Add car', () => {
  it('a new plate becomes my car', async () => {
    const out = await addGarageVehicle(db, ME, { plate_number: 'qa 5678', vehicle_make: 'Honda', vehicle_model: 'City', vehicle_type: 'sedan' })
    assert.equal(out.ok, true)
    assert.equal(vehicles().length, 1)
    assert.equal(vehicles()[0].customer_id, ME)
    assert.equal(vehicles()[0].normalized_plate_number, 'QA5678')
  })

  it('adding my own plate again updates it instead of making a second car', async () => {
    fake.state.tables.vehicles = [car({ customer_id: ME })]
    await addGarageVehicle(db, ME, { plate_number: 'QA 1234', vehicle_make: 'Toyota', vehicle_model: 'Vios', color: 'Red', vehicle_type: 'sedan' })
    assert.equal(vehicles().length, 1)
    assert.equal(vehicles()[0].color, 'Red')
  })

  it("another customer's plate is refused and left untouched", async () => {
    fake.state.tables.vehicles = [car({ customer_id: OTHER })]
    await assert.rejects(
      () => addGarageVehicle(db, ME, { plate_number: 'QA 1234', vehicle_type: 'sedan' }),
      (err) => err.status === 409 && /already linked to another account/.test(err.message),
    )
    assert.equal(vehicles()[0].customer_id, OTHER)
  })

  it('a car the Team Lead saved at intake with no owner becomes mine: the same car row, so the next intake finds me by plate', async () => {
    fake.state.tables.vehicles = [car()]
    const out = await addGarageVehicle(db, ME, { plate_number: 'QA 1234', vehicle_type: 'sedan', color: 'White' })
    assert.equal(out.ok, true, JSON.stringify(out))
    assert.equal(vehicles().length, 1, 'no second car for the same plate')
    assert.equal(vehicles()[0].id, 'veh-1', 'the same car the Team Lead saved (earlier walk-in tickets are not credited to me: owner decision)')
    assert.equal(vehicles()[0].customer_id, ME)
    assert.equal(vehicles()[0].color, 'White')
  })

  it("what the Team Lead typed is kept where I leave a field blank", async () => {
    fake.state.tables.vehicles = [car()]
    await addGarageVehicle(db, ME, { plate_number: 'QA 1234', vehicle_type: 'sedan' })
    assert.equal(vehicles()[0].vehicle_make, 'Toyota')
    assert.equal(vehicles()[0].vehicle_model, 'Vios')
  })
})
