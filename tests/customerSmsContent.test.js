/**
 * Every customer SMS the shop can send must survive the SMS provider:
 * BusyBee is called with Is_Unicode=false, so a curly quote, em dash, ellipsis or peso sign is
 * garbled or rejected. One segment is 160 GSM-7 characters.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { analyzeBusybeeSms } from '../src/lib/notificationCopy.js'
import { QUEUE_STATUS_SMS } from '../src/lib/queueStatusSmsTemplates.js'
import { renderQueueStatusSms } from '../src/lib/queueStatusSms.js'
import { buildBookingNotifyPayload } from '../server/notifyBooking.mjs'

const LONG = {
  customer_name: 'Maria Cristina Dela Cruz-Santos',
  vehicle_make: 'Mercedes-Benz',
  vehicle_model: 'Sprinter Passenger Van Extra Long',
  vehicle_plate: 'NBA 9999',
  service_name: 'Ceramic Coating Premium Plus With Interior Detail And Engine Bay',
  branch: 'bacoor',
  branch_name: 'Hakum Auto Care Bacoor',
  customer_phone: '09170000001',
  customer_id: '3f2b8a52-6c1e-4d0a-9a55-0a1b2c3d4e5f',
}
const SHORT = { ...LONG, customer_name: 'Al', vehicle_make: 'Kia', vehicle_model: 'Rio', service_name: 'Wash' }
const WALKIN = { ...SHORT, customer_name: 'Walk-in' }

function problems(text) {
  const a = analyzeBusybeeSms(text)
  return { text, encoding: a.encoding, credits: a.credits, length: text.length, hasUnicode: a.hasUnicode }
}

describe('rotating floor lines (20 per status) stay GSM-7 and one segment', () => {
  for (const status of Object.keys(QUEUE_STATUS_SMS)) {
    for (const [label, who] of [['long names', LONG], ['short names', SHORT], ['walk-in', WALKIN]]) {
      it(`${status} / ${label}`, () => {
        const bad = []
        QUEUE_STATUS_SMS[status].forEach((_, i) => {
          const text = renderQueueStatusSms(status, who, () => i / QUEUE_STATUS_SMS[status].length + 0.0001)
          const p = problems(text)
          if (p.hasUnicode || p.credits > 1) bad.push(p)
        })
        assert.deepEqual(bad, [])
      })
    }
  }
})

describe('fixed lines (booking lifecycle) stay GSM-7 and one segment', () => {
  for (const status of ['pending', 'confirmed', 'cancelled', 'photos_ready']) {
    for (const [label, who] of [['long names', LONG], ['short names', SHORT]]) {
      it(`${status} / ${label}`, () => {
        const payload = buildBookingNotifyPayload({ ...who, status, scheduled_start: '2026-12-24T10:00:00+08:00' }, status)
        const p = problems(payload.sms)
        assert.equal(p.hasUnicode, false, `non-GSM character in: ${p.text}`)
        assert.ok(p.credits <= 1, `${p.length} chars: ${p.text}`)
      })
    }
  }
})

describe('what actually goes to the provider is plain ASCII', () => {
  it('toSmsSafeText maps typographic characters and leaves normal text alone', async () => {
    const { toSmsSafeText } = await import('../server/busybee.mjs')
    assert.equal(toSmsSafeText('Ceramic Coating Premium P… — “ok” it’s ₱500'), 'Ceramic Coating Premium P... - "ok" it\'s PHP 500')
    assert.equal(toSmsSafeText('Hakum: Wash done. Thank you!'), 'Hakum: Wash done. Thank you!')
    assert.equal(toSmsSafeText(null), '')
  })

  it('every stock editable SMS template, for a long service name, is GSM-7 after the send-point mapping', async () => {
    const { mergeNotificationTemplates, applyTemplateText, bookingNotifyVars } = await import('../src/lib/notificationTemplates.js')
    const { toSmsSafeText } = await import('../server/busybee.mjs')
    const vars = bookingNotifyVars(LONG)
    const bad = []
    for (const t of mergeNotificationTemplates([])) {
      if (!t.sms_body) continue
      const text = toSmsSafeText(applyTemplateText(t.sms_body, vars, ''))
      if (analyzeBusybeeSms(text).hasUnicode) bad.push(t.key)
    }
    assert.deepEqual(bad, [])
  })
})
