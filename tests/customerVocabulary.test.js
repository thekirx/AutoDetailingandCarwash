import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')

/** B-025 (customer app): a customer never reads a staff word, and one thing has one name. */
describe('B-025: customer screens use customer words', () => {
  it('CA-14 the reschedule button says what it does', () => {
    const src = read('src/pages/CustomerVisitPage.jsx')
    assert.doesNotMatch(src, /Schedule for reschedule/)
    assert.match(src, /Ask to change the date/)
  })

  it('CA-18 the cars are called My cars everywhere', () => {
    const cars = read('src/pages/CustomerCarsPage.jsx')
    const account = read('src/pages/CustomerAccountPage.jsx')
    const more = read('src/pages/CustomerMorePage.jsx')
    assert.doesNotMatch(cars, /Your fleet/)
    assert.match(cars, /title="My cars"/)
    assert.doesNotMatch(account, /Your garage/)
    assert.doesNotMatch(more, /Remove from garage/)
    assert.match(more, /Remove from my cars/)
  })

  it('CA-19 the settings page has one name, and the back link says it', () => {
    const vouchers = read('src/pages/CustomerVouchersPage.jsx')
    const more = read('src/pages/CustomerMorePage.jsx')
    assert.doesNotMatch(vouchers, /backLabel="More"/)
    assert.match(vouchers, /backLabel="Settings"/)
    assert.doesNotMatch(more, /SectionHead title="More"/)
    assert.match(more, /SectionHead title="Rewards and news"/)
  })

  it('CA-21, CA-24, CA-43 no staff word (planner, Team Lead, final QC) in what a customer reads', () => {
    const account = read('src/pages/CustomerAccountPage.jsx')
    assert.doesNotMatch(account, /complaint on the planner/)
    assert.match(account, /complaint to the branch manager/)
    assert.doesNotMatch(read('src/pages/CustomerVouchersPage.jsx'), /Team Lead/)
    assert.doesNotMatch(read('src/pages/CustomerVisitPage.jsx'), /Team Lead/)
    assert.doesNotMatch(read('src/lib/promoVoucher.js'), /Show the code to the Team Lead/)
    assert.doesNotMatch(read('src/lib/customerAccountLifecycle.js'), /(Your|The) Team Lead already/)
    const tpl = read('src/lib/notificationTemplates.js')
    assert.doesNotMatch(tpl, /is on final QC/)
    assert.match(tpl, /final check, almost ready/)
  })

  it('CA-27 the booking page says car wash is walk in', () => {
    const src = read('src/pages/CustomerBookPage.jsx')
    assert.doesNotMatch(src, /Washing or detailing\? Walk in/)
    assert.match(src, /Car wash is walk-in\. No booking needed\./)
  })

  it('CA-43 the inbox header and footer use the same word', () => {
    assert.match(read('src/components/NotificationBell.jsx'), /<span>Notifications<\/span>/)
  })
})

describe('B-025 CA-32: the greeting does not shout "there"', () => {
  it('the Home heading is the name, or the greeting when there is no name', () => {
    const account = read('src/pages/CustomerAccountPage.jsx')
    assert.doesNotMatch(account, /firstName \|\| 'there'/)
    assert.match(account, /<h1>\{firstName \|\| greeting\(\)\}<\/h1>/)
    assert.match(account, /\{firstName \? <p className="capp-greet">\{greeting\(\)\},<\/p> : null\}/)
  })
})
