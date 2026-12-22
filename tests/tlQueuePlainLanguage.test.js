import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { describeTicketTime, visibleQueueSummary } from '../src/queue/daylightPresentation.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

// Team Leads are not technical: every number on a car card must say what it measures.
describe('TL queue plain language', () => {
  it('labels the elapsed time with what the car is doing', () => {
    assert.equal(describeTicketTime('waiting', 12), 'Waiting 12 min')
    assert.equal(describeTicketTime('in_progress', 73), 'Washing 1h 13m')
    assert.equal(describeTicketTime('redo', 5), 'Washing again 5 min')
    assert.equal(describeTicketTime('final_checking', 4), 'Checking 4 min')
    assert.equal(describeTicketTime('for_payment', 20), 'At cashier 20 min')
    assert.equal(describeTicketTime('completed', 35), 'Took 35 min')
  })

  it('shows nothing rather than a bare dash when the time is unknown', () => {
    for (const bad of [null, undefined, NaN, -3]) assert.equal(describeTicketTime('waiting', bad), '')
  })

  it('drops summary tiles the role cannot count instead of showing a dash', () => {
    const tiles = [
      { key: 'waiting', label: 'Waiting', value: 2 },
      { key: 'in_progress', label: 'In progress', value: 0 },
      { key: 'final_checking', label: 'Final check', value: 1 },
      { key: 'for_payment', label: 'To pay', value: null },
    ]
    assert.deepEqual(visibleQueueSummary(tiles).map((t) => t.key), ['waiting', 'in_progress', 'final_checking'])
    // A real zero stays: zero waiting cars is useful news, not missing data.
    assert.equal(visibleQueueSummary(tiles)[1].value, 0)
  })

  it('card uses the plain time label and keeps the repeat-customer tag as a small pill', () => {
    const card = read('src/components/ops/DaylightQueueCard.jsx')
    assert.match(card, /describeTicketTime\(/)
    assert.match(card, /daylight-tag[^>]*>Repeat customer/)
  })

  it('queue page hides empty wait stats and unavailable summary tiles', () => {
    const page = read('src/pages/TeamLeadQueuePage.jsx')
    assert.match(page, /visibleQueueSummary\(summary\)/)
    assert.match(page, /averageWait != null \|\| longestWait != null/)
  })
})
