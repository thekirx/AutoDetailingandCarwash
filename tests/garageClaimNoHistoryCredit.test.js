// I14 (decided 31 Dec): claiming a car in My garage never credits earlier walk-in visits.
// A plate can belong to a previous owner, so only the vehicle row changes; tickets, bookings
// and sales keep the customer they were saved with. Staff link a past visit at the counter.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'server/customerPortal.mjs'), 'utf8').replace(/\r\n/g, '\n')

function addCarBody() {
  const start = source.indexOf('// Own row only')
  const end = source.indexOf('export async function mutateCustomerPortal')
  assert.ok(start > 0 && end > start, 'the Add car block can be found')
  return source.slice(start, end)
}

describe('claiming a car in My garage (I14)', () => {
  it('changes only the vehicle row', () => {
    const tables = [...addCarBody().matchAll(/\.from\('([a-z_]+)'\)/g)].map((m) => m[1])
    assert.ok(tables.length > 0)
    assert.deepEqual([...new Set(tables)], ['vehicles'])
  })

  it('never rewrites who an earlier visit belongs to', () => {
    const body = addCarBody()
    for (const table of ['bookings', 'sales', 'queue_tickets', 'loyalty']) {
      assert.ok(!body.includes(`'${table}'`), `Add car must not touch ${table}`)
    }
  })

  it('takes only a car nobody owns, so a previous owner is never overwritten', () => {
    assert.match(addCarBody(), /\.is\('customer_id', null\)/)
  })
})
