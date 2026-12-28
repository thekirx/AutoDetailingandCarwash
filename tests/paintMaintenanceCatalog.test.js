import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { paintMaintenanceActionForSlug } from '../src/lib/paintMaintenance.js'

// D-062 (decided by Claude, 28 Dec): every paint-protection service on sale enrols the car in maintenance reminders,
// and every paid maintenance visit restarts the 6-month clock. Slugs are the live `services` rows read on 28 Dec.
describe('which services enrol a car in paint maintenance (D-062)', () => {
  it('every PPF and ceramic paint package on sale enrols the car', () => {
    for (const slug of ['ppf-basic', 'ppf-high-impact', 'ppf-platinum', 'ppf-ultimate', 'colored-ppf-package', 'satin-matte-ppf-package',
      'ultimate-ceramic-coating', 'platinum-ceramic-coating']) {
      assert.equal(paintMaintenanceActionForSlug(slug), 'enroll', slug)
    }
  })

  it('both maintenance visits on sale restart the clock', () => {
    assert.equal(paintMaintenanceActionForSlug('ceramic-paint-maintenance'), 'reset')
    assert.equal(paintMaintenanceActionForSlug('paint-maintenance-package'), 'reset')
  })

  it('glass, headlight and tint coatings and the paint refresh do not enrol', () => {
    for (const slug of ['glass-ceramic-coating', 'headlight-coating', 'nano-ceramic-tint', 'nano-ceramic-pro-tint', 'nano-ceramic-pro-black-series-tint', 'paint-refresh-package']) {
      assert.equal(paintMaintenanceActionForSlug(slug), null, slug)
    }
  })

  it('older bookings on retired services still count', () => {
    assert.equal(paintMaintenanceActionForSlug('ceramic-coating'), 'enroll')
    assert.equal(paintMaintenanceActionForSlug('paint-protection-film'), 'enroll')
    assert.equal(paintMaintenanceActionForSlug('paint-maintenance'), 'reset')
  })
})
