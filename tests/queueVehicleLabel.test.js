import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatQueueVehicleLabel } from '../src/queue/queueLogic.js'

const ticket = { vehicle_year: 2020, vehicle_make: 'Toyota', vehicle_model: 'Vios' }

describe('queue vehicle label hides the year for Team Leads', () => {
  it('omits the year for a Team Lead, including a temporary Team Lead', () => {
    assert.equal(formatQueueVehicleLabel(ticket, { role: 'team_lead' }), 'Toyota Vios')
    assert.equal(
      formatQueueVehicleLabel(ticket, { role: 'staff', temp_role: 'team_lead', temp_role_date: '2099-01-01' }),
      'Toyota Vios',
    )
  })

  it('keeps the year for other roles', () => {
    assert.equal(formatQueueVehicleLabel(ticket, { role: 'BossMich' }), '2020 Toyota Vios')
    assert.equal(formatQueueVehicleLabel(ticket, { role: 'admin' }), '2020 Toyota Vios')
  })

  it('falls back to a plain label when nothing is known', () => {
    assert.equal(formatQueueVehicleLabel({}, { role: 'team_lead' }), '')
    assert.equal(formatQueueVehicleLabel({ vehicle_year: 2020 }, { role: 'team_lead' }), '')
  })
})

describe('ticket editor uses the role-aware vehicle label', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const editor = readFileSync(join(root, 'src/components/QueueTicketEditor.jsx'), 'utf8')

  it('never prints ticket.vehicle_year directly', () => {
    assert.doesNotMatch(editor, /ticket\.vehicle_year/)
    assert.match(editor, /formatQueueVehicleLabel\(ticket, profile\)/)
  })
})
