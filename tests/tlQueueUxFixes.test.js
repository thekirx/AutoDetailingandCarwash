import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const editor = readFileSync(join(root, 'src/components/QueueTicketEditor.jsx'), 'utf8')
const tlPage = readFileSync(join(root, 'src/pages/TeamLeadQueuePage.jsx'), 'utf8')
const card = readFileSync(join(root, 'src/components/ops/DaylightQueueCard.jsx'), 'utf8')
const newTicket = readFileSync(join(root, 'src/pages/OperationsPages.jsx'), 'utf8')
const api = readFileSync(join(root, 'src/queue/queueApi.js'), 'utf8')

describe('TL queue UX — size, crew-first, start, price', () => {
  it('ticket editor guides the crew gate and the next status step', () => {
    assert.match(editor, /Choose who will handle this car, then start the service/)
    assert.match(editor, /Assign crew and start service/)
    assert.match(editor, /When the work is complete, move this car to final check/)
    assert.match(editor, /Move to final check/)
    assert.match(editor, /Send to payment/)
  })

  it('exposes car size editor and optional price fold', () => {
    assert.match(editor, /Car size \(pricing\)/)
    assert.match(editor, /updateTicketVehicleType/)
    assert.match(editor, /Save car size/)
    assert.match(editor, /Adjust price \(optional\)/)
    assert.match(editor, /Reason \(optional\)/)
    assert.match(editor, /Services on this visit/)
  })

  it('queue list offers one crew-and-start action through the existing ticket modal', () => {
    assert.match(card, /Assign crew and start/)
    assert.match(card, /Tap Assign crew/)
    assert.match(card, /ticket\.customer_name/)
    assert.match(card, /daylight-car-notes/)
    assert.match(card, /formatQueueNumberForKind/)
    assert.match(card, /Repeat customer/)
    assert.match(tlPage, /customer_id/)
    assert.match(card, /onClick=\{onOpen\}/)
    assert.match(tlPage, /onOpen=\{\(\) => setEditBookingId\(ticket\.booking_id\)\}/)
    assert.match(tlPage, /canManage/)
    assert.match(tlPage, /open=/)
  })

  it('new ticket keeps size pick and opens queue modal after create', () => {
    assert.match(newTicket, /_sizeReady/)
    assert.match(newTicket, /queue\?open=/)
    assert.match(api, /export async function updateTicketVehicleType/)
  })
})
