// D-129: customers rate each visit (stars, thumbs) into service_reviews, but "Reviews" sent staff to Form Results,
// which never reads that table, so the ratings were saved and seen by nobody. The Reviews inbox must be the page.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { buildSmartSearchDestinations } from '../src/lib/smartSearchCatalog.js'
import { ROLES } from '../src/auth/permissions.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

describe('Reviews inbox is reachable (D-129)', () => {
  const app = read('src/App.jsx')

  it('/operations/reviews renders the Reviews page, not a redirect to Form Results', () => {
    const route = app.split('\n').find((l) => /path="reviews"/.test(l)) || ''
    assert.match(route, /<ReviewsPage \/>/)
    assert.doesNotMatch(route, /Navigate/)
    assert.match(app, /const ReviewsPage = lazy\(\(\) => import\('\.\/pages\/ReviewsPage'\)\)/)
  })

  it('the page that opens reads the visit ratings table', () => {
    assert.match(read('src/pages/ReviewsPage.jsx'), /from\('service_reviews'\)/)
  })

  it('search sends "reviews / ratings" to the Reviews inbox', () => {
    // D-152: the menu now lists Reviews, and search merges entries that share a destination, so the
    // menu label wins and the older "Customer Reviews & Feedback" words stay searchable as keywords.
    const item = buildSmartSearchDestinations({ role: ROLES.SUPER_ADMIN, branch_slug: null, permission_grants: {} }).find((i) => i.to === '/operations/reviews')
    assert.ok(item, 'a search entry for reviews')
    assert.match(`${item.label} ${item.keywords}`, /Customer Reviews/)
    assert.match(item.keywords, /ratings/)
  })
})
