import assert from 'node:assert/strict'
import { buildBookingNotifyPayload, buildOpsNotifyCopy, buildOpsNotifyRule, isEligibleStatusSmsBooking, isSilentRedoNotify, notifyBookingStatus } from '../server/notifyBooking.mjs'
import { normalizePhMobile } from '../server/busybee.mjs'

assert.equal(normalizePhMobile('09171234567'), '639171234567')
assert.equal(normalizePhMobile('+63 917 123 4567'), '639171234567')

const booking = {
  id: 'b1',
  customer_phone: '09171234567',
  customer_id: 'c1',
  customer_name: 'Ana',
  branch: 'bacoor',
  vehicle_plate: 'ABC1234',
  service_name: 'Ceramic Coating',
  scheduled_start: '2026-07-23T10:00:00+08:00',
  status: 'pending',
}

const pending = buildBookingNotifyPayload(booking, 'pending')
assert.equal(pending.kind, 'booking_received')
assert.equal(pending.url, '/account')
assert.match(pending.sms, /Hakum/)
assert.match(pending.sms, /Ceramic Coating/)

const guest = buildBookingNotifyPayload({ ...booking, customer_id: null }, 'confirmed')
assert.equal(guest.url, '/book')
assert.equal(guest.kind, 'booking_confirm')
assert.match(guest.sms, /Ceramic Coating/)

const checking = buildBookingNotifyPayload(booking, 'final_checking', null, { random: () => 0 })
assert.equal(checking.kind, 'booking_status')
assert.equal(checking.url, '/account/queue')
assert.match(checking.sms, /final|inspection|check/i)
assert.doesNotMatch(checking.sms, /\bAna\b/)

// For releasing is retired: no copy, nothing sent.
assert.equal(buildBookingNotifyPayload(booking, 'for_releasing'), null)
assert.equal(buildOpsNotifyCopy(booking, 'for_releasing'), null)

assert.equal(buildBookingNotifyPayload(booking, 'nope'), null)

// Failed QA is silent: the fail itself and the redo pass (redo_at stamped) send nothing.
const failed = { ...booking, redo_at: '2026-10-09T05:00:00Z' }
assert.equal(isSilentRedoNotify(booking, 'redo'), true)
assert.equal(buildBookingNotifyPayload(booking, 'redo'), null)
assert.equal(buildOpsNotifyCopy(booking, 'redo'), null)
for (const status of ['in_progress', 'final_checking']) {
  assert.equal(isSilentRedoNotify(failed, status), true, status)
  assert.equal(buildBookingNotifyPayload(failed, status), null, status)
  assert.equal(buildOpsNotifyCopy(failed, status), null, `${status} ops`)
  assert.ok(buildBookingNotifyPayload(booking, status), `${status} still notifies without a fail`)
}
// The money steps after a redo still reach the customer.
assert.ok(buildBookingNotifyPayload(failed, 'for_payment'))
assert.ok(buildBookingNotifyPayload(failed, 'completed'))
assert.deepEqual(await notifyBookingStatus(failed, 'redo'), { skipped: true, reason: 'redo_silent' })

const photos = buildBookingNotifyPayload(booking, 'photos_ready')
assert.equal(photos.kind, 'booking_photos')
assert.match(photos.sms, /photos ready|app/i)
assert.equal(photos.url, '/account')

const off = buildBookingNotifyPayload(booking, 'pending', {
  'booking.pending.customer': { enabled: false },
})
assert.equal(off, null)

const custom = buildBookingNotifyPayload(booking, 'pending', {
  'booking.pending.customer': { enabled: true, title: 'Got it {name}', body: 'At {branch}', sms_body: 'SMS {plate}' },
})
assert.equal(custom.title, 'Got it Ana')
assert.equal(custom.sms, 'SMS ABC1234')

const editedWaiting = buildBookingNotifyPayload(booking, 'waiting', {
  'booking.waiting.customer': { enabled: true, sms_body: 'Fixed line {plate}' },
}, { random: () => 0 })
assert.equal(editedWaiting.sms, 'Fixed line ABC1234')

const opsRule = buildOpsNotifyRule(booking, 'waiting')
assert.equal(opsRule.branch, 'bacoor')
assert.deepEqual(opsRule.roles, ['admin', 'team_lead', 'operations_lead']) // B-003: owners hear money and exceptions only
const detailRule = buildOpsNotifyRule({ ...booking, services: { slug: 'ceramic-coating', pay_category: 'detailing' } }, 'confirmed')
assert.ok(detailRule.roles.includes('detailer'))

const named = buildBookingNotifyPayload({ ...booking, branch_name: 'Bacoor' }, 'waiting', null, { random: () => 0 })
assert.match(named.body, /at Bacoor\./)
assert.match(named.sms, /Hi Ana!/)
assert.match(named.sms, /ABC1234/)
assert.doesNotMatch(named.sms, /Walk-in/)

const walkIn = buildBookingNotifyPayload(
  { ...booking, customer_name: 'Walk-in · ABC1234', customers: { full_name: 'Ben Santos' } },
  'for_payment',
  null,
  { random: () => 0 },
)
assert.match(walkIn.sms, /^Hi Ben! /)
assert.doesNotMatch(walkIn.sms, /Walk-in/)

const opsCopy = buildOpsNotifyCopy(booking, 'waiting')
assert.equal(opsCopy.url, '/operations/queue')
assert.match(opsCopy.body, /ABC1234/)

// Strict SMS eligibility: Detailing, Services, and Packages only; merch/products excluded.
assert.equal(isEligibleStatusSmsBooking({ service_name: 'Bacoor Wash', services: { pay_category: 'wash', slug: 'wash' } }), true)
assert.equal(isEligibleStatusSmsBooking({ service_name: 'Wash + Wax Package', services: { pay_category: 'package', slug: 'wash-wax' } }), true)
assert.equal(isEligibleStatusSmsBooking({ service_name: 'Ceramic Coating', services: { pay_category: 'detailing', slug: 'ceramic-coating' } }), true)
assert.equal(isEligibleStatusSmsBooking({ service_name: 'ClearPro PPF', services: { pay_category: 'ppf', slug: 'paint-protection-film' } }), true)
assert.equal(isEligibleStatusSmsBooking({ service_name: 'Hakum Keychain', services: { pay_category: 'merch', item_type: 'product', slug: 'hakum-keychain' } }), false)
assert.equal(isEligibleStatusSmsBooking({ service_name: 'Latte', services: { pay_category: 'coffee', slug: 'caffe-latte' } }), false)
assert.equal(isEligibleStatusSmsBooking({}), false)

console.log('notifyBooking + busybee normalize: ok')
