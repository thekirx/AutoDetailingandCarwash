// D-070: BrandTxt said DELIVRD for texts the owner never received. A real network report comes back
// later than the submit; one stamped the same second as the submit is not proof of delivery.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { smsDeliveryVerdict } from '../server/busybee.mjs'

test('a network delivery report (minutes-rounded, after or near submit) counts as delivered', () => {
  assert.equal(smsDeliveryVerdict({ Status: 'DELIVRD', SubmitDate: '23 Nov 2026 22:00:15', DoneDate: '23 Nov 2026 22:00:00' }), 'delivered')
  assert.equal(smsDeliveryVerdict({ Status: 'DELIVRD', SubmitDate: '24 Dec 2026 21:10:31', DoneDate: '24 Dec 2026 21:10:45' }), 'delivered')
})

test('DELIVRD stamped the same second as the submit is unconfirmed', () => {
  assert.equal(smsDeliveryVerdict({ Status: 'DELIVRD', SubmitDate: '24 Dec 2026 17:57:08', DoneDate: '24 Dec 2026 17:57:08' }), 'unconfirmed')
})

test('failed, waiting and missing reports', () => {
  assert.equal(smsDeliveryVerdict({ Status: 'FAILED', SubmitDate: '18 Dec 2026 17:52:00', DoneDate: '18 Dec 2026 17:52:00' }), 'failed')
  assert.equal(smsDeliveryVerdict({ Status: 'UNDELIV' }), 'failed')
  assert.equal(smsDeliveryVerdict({ Status: 'Success' }), 'pending')
  assert.equal(smsDeliveryVerdict(null), 'no_report')
  assert.equal(smsDeliveryVerdict(''), 'no_report')
})
