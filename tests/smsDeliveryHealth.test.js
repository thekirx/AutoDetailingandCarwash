/**
 * D-070 made visible: "sent" only means BrandTxt accepted (and charged) a text. The Owner's BusyBee card now also says how many
 * of the latest texts the phone network confirmed, so a gateway that accepts but never delivers is seen on screen, not found by a script.
 * Runs the real server code against the local fake of Supabase (127.0.0.1 only); BrandTxt's report is a stand-in.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { startFakeBackend } from './helpers/fakeBackend.js'
import { formatSmsDeliveryHealth } from '../src/lib/busybeeHealth.js'

let fake
let db
let smsDeliveryHealth
let summarizeSmsDelivery

before(async () => {
  fake = await startFakeBackend({ tables: {} })
  db = createClient(fake.url, 'fake-service-key', { auth: { persistSession: false, autoRefreshToken: false } })
  ;({ smsDeliveryHealth, summarizeSmsDelivery } = await import('../server/smsDeliveryHealth.mjs'))
})
after(async () => { await fake?.close() })
beforeEach(() => { fake.reset(); fake.state.tables.sms_events = [] })

const at = (minsAgo) => new Date(Date.now() - minsAgo * 60_000).toISOString()
const sent = (id, minsAgo, over = {}) => ({
  id: `e-${id}`, provider: 'busybee', status: 'sent', event_type: 'booking_status', created_at: at(minsAgo),
  provider_response: JSON.stringify({ ErrorCode: 0, Data: [{ MessageId: id }] }), ...over,
})
const SAME = { Status: 'DELIVRD', SubmitDate: '29 Dec 2026 16:15:22', DoneDate: '29 Dec 2026 16:15:22' }
const REAL = { Status: 'DELIVRD', SubmitDate: '29 Dec 2026 16:15:22', DoneDate: '29 Dec 2026 16:16:00' }

describe('summarizeSmsDelivery', () => {
  it('counts each verdict and warns when any text is unconfirmed or failed', () => {
    const s = summarizeSmsDelivery(['delivered', 'unconfirmed', 'unconfirmed', 'failed', 'pending', 'no_report'])
    assert.deepEqual({ ...s }, { checked: 6, delivered: 1, unconfirmed: 2, failed: 1, pending: 1, noReport: 1, level: 'warn' })
  })
  it('is ok when everything checked was confirmed, and none when nothing was checked', () => {
    assert.equal(summarizeSmsDelivery(['delivered', 'delivered']).level, 'ok')
    assert.equal(summarizeSmsDelivery([]).level, 'none')
  })
})

describe('smsDeliveryHealth', () => {
  it('asks BrandTxt about the latest accepted texts and reports them as unconfirmed when stamped the same second', async () => {
    fake.state.tables.sms_events = [sent('m1', 5), sent('m2', 10), sent('m3', 15)]
    const asked = []
    const res = await smsDeliveryHealth(db, { fetchStatus: async (id) => { asked.push(id); return SAME } })
    assert.deepEqual(asked.sort(), ['m1', 'm2', 'm3'])
    assert.equal(res.checked, 3)
    assert.equal(res.unconfirmed, 3)
    assert.equal(res.level, 'warn')
  })

  it('counts a later network time as delivered', async () => {
    fake.state.tables.sms_events = [sent('m1', 5), sent('m2', 10)]
    const res = await smsDeliveryHealth(db, { fetchStatus: async (id) => (id === 'm1' ? REAL : SAME) })
    assert.equal(res.delivered, 1)
    assert.equal(res.unconfirmed, 1)
  })

  it('checks at most `limit` texts, newest first, and ignores texts that were not accepted or are older than the window', async () => {
    fake.state.tables.sms_events = [
      sent('new1', 1), sent('new2', 2), sent('new3', 3),
      sent('failedrow', 4, { status: 'failed' }),
      sent('old', 60 * 24 * 5),
    ]
    const asked = []
    const res = await smsDeliveryHealth(db, { limit: 2, fetchStatus: async (id) => { asked.push(id); return REAL } })
    assert.deepEqual(asked.sort(), ['new1', 'new2'])
    assert.equal(res.checked, 2)
  })

  it('never throws: a BrandTxt error shows as "no report", and an empty log as none', async () => {
    fake.state.tables.sms_events = [sent('m1', 5)]
    const res = await smsDeliveryHealth(db, { fetchStatus: async () => { throw new Error('boom') } })
    assert.equal(res.noReport, 1)
    fake.state.tables.sms_events = []
    assert.equal((await smsDeliveryHealth(db, { fetchStatus: async () => REAL })).level, 'none')
  })
})

describe('formatSmsDeliveryHealth (what the Owner reads)', () => {
  it('says plainly that accepted is not delivered, with the count', () => {
    const t = formatSmsDeliveryHealth({ checked: 8, delivered: 0, unconfirmed: 8, failed: 0, pending: 0, noReport: 0, level: 'warn' })
    assert.equal(t.tone, 'warn')
    assert.match(t.text, /0 of 8/)
    assert.match(t.text, /phone network/i)
  })
  it('is calm when confirmed, and silent when there is nothing to show', () => {
    assert.equal(formatSmsDeliveryHealth({ checked: 4, delivered: 4, unconfirmed: 0, failed: 0, pending: 0, noReport: 0, level: 'ok' }).tone, 'ok')
    assert.equal(formatSmsDeliveryHealth({ checked: 0, level: 'none' }), null)
    assert.equal(formatSmsDeliveryHealth(null), null)
  })
})
