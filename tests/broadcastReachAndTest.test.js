import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { broadcastReach } from '../server/broadcastAudience.mjs'
import { broadcastReachText, broadcastSentText } from '../src/lib/broadcastConfirm.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')

/** B-014: the Owner sees how many people a broadcast reaches before sending, and can send a test to themselves. */
describe('B-014: reach count', () => {
  const customers = [
    { id: 'c1', notify_push: true },
    { id: 'c2', notify_push: false },
    { id: 'c3', notify_push: null },
    { id: 'c4' },
  ]

  it('counts customers who can receive it and those who opted out', () => {
    const r = broadcastReach({ customers, staff: [] })
    assert.equal(r.customers, 3, 'an unset preference still receives it, only an explicit false opts out')
    assert.equal(r.optedOut, 1)
    assert.equal(r.employees, 0)
    assert.equal(r.reach, 3)
  })

  it('adds staff to the total', () => {
    const r = broadcastReach({ customers, staff: [{ id: 's1' }, { id: 's2' }, { id: null }] })
    assert.equal(r.employees, 2, 'a row with no id cannot receive anything')
    assert.equal(r.reach, 5)
  })

  it('empty input reaches nobody', () => {
    assert.deepEqual(broadcastReach({}), { customers: 0, optedOut: 0, employees: 0, reach: 0 })
  })

  it('says the number in words, and says so when it is nobody', () => {
    assert.match(broadcastReachText({ reach: 1, optedOut: 0 }), /1 person/)
    assert.match(broadcastReachText({ reach: 40, optedOut: 3 }), /40 people/)
    assert.match(broadcastReachText({ reach: 40, optedOut: 3 }), /3 .*turned off/i)
    assert.match(broadcastReachText({ reach: 0, optedOut: 0 }), /nobody/i)
    assert.match(broadcastReachText({ reach: 40, opted_out: 3 }), /3 .*turned off/i, 'the server spells it opted_out')
    assert.equal(broadcastReachText(null), '')
  })

  it('reports what was really sent, including failures and skips', () => {
    assert.equal(broadcastSentText({ sent: 12, failed: 0, skipped: 0 }), 'Reached 12 people.')
    assert.match(broadcastSentText({ sent: 1, failed: 0, skipped: 0 }), /Reached 1 person\./)
    assert.match(broadcastSentText({ sent: 10, failed: 2, skipped: 3 }), /2 failed/)
    assert.match(broadcastSentText({ sent: 10, failed: 2, skipped: 3 }), /3 skipped/)
  })
})

describe('B-014: the server side of reach and test send', () => {
  const src = read('server/notificationBroadcastApi.mjs')
  const post = src.slice(src.indexOf('export async function handleNotificationBroadcastRequest'))

  it('a dry run counts and returns before anything is delivered or logged', () => {
    const dry = post.indexOf('body.dry_run === true')
    assert.ok(dry > 0, 'dry_run is read from the body')
    const ret = post.indexOf('dry_run: true', dry)
    assert.ok(ret > dry, 'and answered')
    const firstDeliver = post.indexOf('await deliverPersonalized(', dry)
    const insert = post.indexOf(".from('notification_broadcasts')\n    .insert(logRow)")
    // Every delivery and the log insert sit in code that a dry run skips or returns before.
    assert.ok(ret < insert, 'the dry-run answer comes before the log row is written')
    assert.ok(post.slice(dry, firstDeliver).includes('dryRun'), 'delivery is guarded by the dry-run flag')
  })

  it('a test send goes only to the person who pressed it, is marked as a test, and is not logged as a campaign', () => {
    const t = post.indexOf('body.test_send === true')
    assert.ok(t > 0)
    const block = post.slice(t, post.indexOf('const resolved = resolveBroadcastAudience', t))
    assert.match(block, /\[staff\.id\]|id: staff\.id/)
    assert.match(block, /\[Test\]/)
    assert.doesNotMatch(block, /notification_broadcasts/)
    assert.match(block, /return json\(res, 200, \{ test: true/)
  })

  it('both options only run after the same sign-in and role check as a real send', () => {
    const auth = post.indexOf("!ALLOWED.has(staff.role)")
    assert.ok(auth > 0 && auth < post.indexOf('body.dry_run === true') && auth < post.indexOf('body.test_send === true'))
  })
})

describe('B-014: the Broadcast screen uses them', () => {
  const page = read('src/pages/NotificationsPage.jsx')
  const confirm = read('src/components/ops/ConfirmDialog.jsx')

  it('asks for the reach count when the confirm opens, and shows it', () => {
    assert.match(page, /dry_run: true/)
    assert.match(page, /broadcastReachText\(/)
  })

  it('will not send while the count is loading or when it would reach nobody', () => {
    assert.match(page, /confirmDisabled=/)
    assert.match(confirm, /confirmDisabled/)
  })

  it('has a Send me a test button that uses test_send and shows what the server says', () => {
    assert.match(page, /Send me a test/)
    assert.match(page, /test_send: true/)
  })

  it('says how many people a finished send really reached', () => {
    assert.match(page, /broadcastSentText\(/)
    assert.doesNotMatch(page, /toast\.success\(`Sent \$\{data\.sent\} · failed/)
  })
})
