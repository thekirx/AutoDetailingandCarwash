import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { broadcastConfirmSummary } from '../src/lib/broadcastConfirm.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const page = readFileSync(join(root, 'src/pages/NotificationsPage.jsx'), 'utf8').replace(/\r\n/g, '\n')
const branches = [{ slug: 'bacoor', name: 'Bacoor' }, { slug: 'batangas', name: 'Batangas' }]
const base = { audience_group: 'customers', target_audience: 'all', employee_scope: 'all', employee_roles: [], branch_slug: '', title: 'Free wax', body: 'This Saturday only.' }

/** B-014: Send used to go to everyone at once, with no confirm and no words saying who would get it. */
describe('B-014: the Owner confirms who a broadcast reaches before it is sent', () => {
  it('says plainly when it goes to every customer', () => {
    const s = broadcastConfirmSummary(base, { branches })
    assert.match(s.who, /every customer/i)
    assert.equal(s.wide, true)
  })

  it('names the branch when it goes to one branch, and is not wide', () => {
    const s = broadcastConfirmSummary({ ...base, target_audience: 'branch', branch_slug: 'bacoor' }, { branches })
    assert.match(s.who, /Bacoor/)
    assert.equal(s.wide, false)
  })

  it('names the service kind', () => {
    assert.match(broadcastConfirmSummary({ ...base, target_audience: 'detailing' }, { branches }).who, /detailing/i)
    assert.match(broadcastConfirmSummary({ ...base, target_audience: 'wash' }, { branches }).who, /wash/i)
  })

  it('says staff groups in words: everyone, one branch, or named roles', () => {
    const all = broadcastConfirmSummary({ ...base, audience_group: 'employees' }, { branches })
    assert.match(all.who, /all staff/i)
    const one = broadcastConfirmSummary({ ...base, audience_group: 'employees', employee_scope: 'branch', branch_slug: 'batangas' }, { branches })
    assert.match(one.who, /Batangas/)
    const roles = broadcastConfirmSummary({ ...base, audience_group: 'employees', employee_scope: 'roles', employee_roles: ['detailer', 'team_lead'] }, { branches })
    assert.match(roles.who, /Detailer/)
    assert.match(roles.who, /Team Lead/)
  })

  it('customers and staff together names both', () => {
    const s = broadcastConfirmSummary({ ...base, audience_group: 'both' }, { branches })
    assert.match(s.who, /customer/i)
    assert.match(s.who, /staff/i)
  })

  it('repeats the message so the last look is on the words', () => {
    const s = broadcastConfirmSummary(base, { branches })
    assert.match(s.message, /Free wax/)
    assert.match(s.message, /This Saturday only/)
  })

  it('states that it goes out now as a phone notification and cannot be recalled', () => {
    const s = broadcastConfirmSummary(base, { branches })
    assert.match(s.how, /notification/i)
    assert.match(s.how, /cannot be (recalled|undone|taken back)/i)
  })

  it('the Send button asks first and only the confirm sends', () => {
    assert.match(page, /broadcastConfirmSummary\(/)
    assert.match(page, /confirmSend|setConfirmSend/)
    assert.doesNotMatch(page, /<form onSubmit=\{send\}/, 'the form must not call send directly')
  })
})
