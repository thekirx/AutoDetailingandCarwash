import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DATA_CENTER_PURGE_TARGETS } from '../src/lib/dataCenterLogic.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const page = readFileSync(join(root, 'src/pages/DataCenterPage.jsx'), 'utf8').replace(/\r\n/g, '\n')

/** D-151: the closed purge select showed its stored value ("archived_bookings") instead of words. */
describe('D-151: the purge select never shows a raw key', () => {
  it('every purge target has a plain label without an underscore', () => {
    for (const [id, t] of Object.entries(DATA_CENTER_PURGE_TARGETS)) {
      assert.ok(t.label && !t.label.includes('_') && t.label !== id, `${id} label`)
    }
  })

  it('the closed select renders the chosen target label, or a prompt, not the value', () => {
    const at = page.indexOf('aria-label="What to clear"')
    assert.ok(at > -1)
    const trigger = page.slice(at, page.indexOf('</SelectTrigger>', at))
    assert.doesNotMatch(trigger, /<SelectValue\s*\/>/, 'SelectValue falls back to the raw value')
    assert.match(trigger, /selectedPurge/)
  })
})
