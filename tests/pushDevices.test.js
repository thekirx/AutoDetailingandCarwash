import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { countPushDevices } from '../server/pushDevicesApi.mjs'
import { pushDevicesLabel } from '../src/lib/pushDevices.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')

/** B-035: show whether a customer's phone is really signed up for alerts, not just their setting. */
describe('B-035: counting signed-up phones', () => {
  it('counts distinct devices per customer and never returns an endpoint or key', () => {
    const rows = [
      { user_id: 'a', endpoint: 'https://push/1' },
      { user_id: 'a', endpoint: 'https://push/2' },
      { user_id: 'a', endpoint: 'https://push/2' },
      { user_id: 'b', endpoint: 'https://push/3' },
    ]
    assert.deepEqual(countPushDevices(rows, ['a', 'b', 'c']), { a: 2, b: 1, c: 0 })
    assert.doesNotMatch(JSON.stringify(countPushDevices(rows, ['a'])), /push\//)
  })

  it('ignores customers that were not asked for and rows with no user', () => {
    assert.deepEqual(countPushDevices([{ user_id: 'z', endpoint: 'x' }, { endpoint: 'y' }], ['a']), { a: 0 })
  })
})

describe('B-035: the words staff see', () => {
  it('says how many phones, in plain words', () => {
    assert.equal(pushDevicesLabel(0), 'No phone signed up yet')
    assert.equal(pushDevicesLabel(1), '1 phone signed up')
    assert.equal(pushDevicesLabel(3), '3 phones signed up')
    assert.equal(pushDevicesLabel(null), '')
    assert.equal(pushDevicesLabel(undefined), '')
  })
})

describe('B-035: the server call is staff only and wired everywhere', () => {
  const api = read('server/pushDevicesApi.mjs')
  it('needs a signed-in staff member with CRM access and a list of ids, and is read only', () => {
    assert.match(api, /canAccessCrm\(/)
    assert.match(api, /Unauthorized|401/)
    assert.match(api, /403/)
    assert.doesNotMatch(api, /\.(insert|update|delete|upsert)\(/)
  })
  it('is an operation, a rewrite and a dev route', () => {
    assert.match(read('api/notifications.js'), /'push-devices': handlePushDevicesRequest/)
    assert.match(read('vercel.json'), /"source": "\/api\/push-devices", "destination": "\/api\/notifications\?operation=push-devices"/)
    assert.match(read('vite.config.js'), /mount\('\/api\/push-devices'/)
  })
})

describe('B-035: the profile shows it', () => {
  it('reads the count for the open customer and shows it beside the setting', () => {
    const dialog = read('src/pages/crm/CustomerProfileDialog.jsx')
    assert.match(dialog, /fetchPushDevices\(/)
    assert.match(dialog, /pushDevicesLabel\(/)
  })
})
