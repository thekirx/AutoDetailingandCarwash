import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('POS & Queue service modification syncs pos_handoffs/transactions without duplicates', () => {
  it('updateTicketService re-syncs send_queue_ticket_to_payment when ticket status is for_payment', () => {
    const api = read('src/queue/queueApi.js')
    const fnStart = api.indexOf('export async function updateTicketService(')
    assert.ok(fnStart > -1)
    const fnBody = api.slice(fnStart, api.indexOf('export async function updateTicketVehicleType('))
    assert.match(fnBody, /for_payment/)
    assert.match(fnBody, /send_queue_ticket_to_payment/)
  })

  it('PosPage handleModifyHandoffService passes ticket status so pos_handoffs & transactions re-sync cleanly', () => {
    const pos = read('src/pages/PosPage.jsx')
    const fnStart = pos.indexOf('async function handleModifyHandoffService()')
    assert.ok(fnStart > -1)
    const fnBody = pos.slice(fnStart, pos.indexOf('async function handleReturnToQueue('))
    assert.match(fnBody, /status:\s*booking\.status\s*\|\|\s*'for_payment'/)
  })

  it('syncPaymentHandoffIfNeeded re-syncs only when ticket status is for_payment', async () => {
    const { syncPaymentHandoffIfNeeded } = await import('../src/queue/paymentSync.js')
    const rpcCalls = []
    const rpcStub = async (fn, params) => {
      rpcCalls.push({ fn, params })
      return { error: null }
    }

    await syncPaymentHandoffIfNeeded({ bookingId: 'bk-1', status: 'in_progress', rpc: rpcStub })
    assert.equal(rpcCalls.length, 0)

    await syncPaymentHandoffIfNeeded({ bookingId: 'bk-1', status: 'for_payment', rpc: rpcStub })
    assert.deepEqual(rpcCalls, [{ fn: 'send_queue_ticket_to_payment', params: { input_booking_id: 'bk-1' } }])
  })

  it('updateTicketPrice and updateTicketVehicleType re-sync pos_handoffs/transactions when for_payment', () => {
    const api = read('src/queue/queueApi.js')
    const priceBody = api.slice(api.indexOf('export async function updateTicketPrice('), api.indexOf('export async function updateTicketService('))
    const sizeBody = api.slice(api.indexOf('export async function updateTicketVehicleType('), api.indexOf('export async function assignStaff('))
    assert.match(priceBody, /syncPaymentHandoffIfNeeded/)
    assert.match(sizeBody, /syncPaymentHandoffIfNeeded/)
  })

  it('PosPage handleReturnToQueue uses adminOverrideTicketStatus seam instead of raw RPC bypass', () => {
    const pos = read('src/pages/PosPage.jsx')
    const fnStart = pos.indexOf('async function handleReturnToQueue(')
    const fnBody = pos.slice(fnStart, pos.indexOf('async function checkout('))
    assert.match(fnBody, /adminOverrideTicketStatus/)
    assert.doesNotMatch(fnBody, /supabase\.rpc\(\s*'admin_override_queue_status'/)
  })
})
