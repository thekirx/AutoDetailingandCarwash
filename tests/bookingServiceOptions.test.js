// The booking window's Service list. Found live 24 Dec: a maintenance visit booked on the retired
// "Paint Maintenance" service showed its raw id (44444444-…) because the list holds only services on sale.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bookingServiceOptions } from '../src/lib/bookingServiceOptions.js'

const onSale = [
  { id: 's1', name: 'Ceramic Paint Maintenance', slug: 'ceramic-paint-maintenance' },
  { id: 's2', name: 'Basic PPF Package', slug: 'ppf-basic' },
  { id: 's2b', name: 'Basic PPF Package', slug: 'ppf-basic-old' },
]

test('lists each service on sale once by name', () => {
  assert.deepEqual(bookingServiceOptions({ formServices: onSale, services: onSale, serviceId: 's1' }).map((o) => o.label), ['Ceramic Paint Maintenance', 'Basic PPF Package'])
})

test('a booking on a service that is no longer on sale shows its name, marked retired, never a raw id', () => {
  const opts = bookingServiceOptions({ formServices: onSale, services: onSale, serviceId: '44444444-4444-4444-8444-444444444444', serviceLabel: 'Paint Maintenance' })
  assert.deepEqual(opts[0], { value: '44444444-4444-4444-8444-444444444444', label: 'Paint Maintenance (retired)' })
})

test('with no name known it still says what it is', () => {
  const opts = bookingServiceOptions({ formServices: onSale, services: onSale, serviceId: 'gone' })
  assert.deepEqual(opts[0], { value: 'gone', label: 'Retired service' })
})

test('a current service outside the floor list (e.g. a carwash row) keeps its own name', () => {
  const services = [...onSale, { id: 'w1', name: 'Basic Wash', slug: 'basic-wash' }]
  assert.deepEqual(bookingServiceOptions({ formServices: onSale, services, serviceId: 'w1' })[0], { value: 'w1', label: 'Basic Wash' })
})

test("the booking's own service is always an option, even when another service has the same name", () => {
  const opts = bookingServiceOptions({ formServices: onSale, services: onSale, serviceId: 's2b' })
  assert.ok(opts.some((o) => o.value === 's2b'), 'selected value must have an option, or the list shows the raw id')
})
