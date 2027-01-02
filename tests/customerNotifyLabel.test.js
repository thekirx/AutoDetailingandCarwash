import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dialog = readFileSync(join(root, 'src/pages/crm/CustomerProfileDialog.jsx'), 'utf8').replace(/\r\n/g, '\n')

/** B-014 (CU-11): the profile said "Push on" from a saved setting, which reads as a fact about a phone. */
describe('B-014: the customer profile does not claim a device it has not checked', () => {
  it('says what the setting is, not that push is working', () => {
    assert.doesNotMatch(dialog, /'Push on'|'Push off'/)
    assert.match(dialog, /Notifications allowed/)
    assert.match(dialog, /Notifications off/)
  })

  it('explains that it is their setting and not proof a phone is signed up', () => {
    assert.match(dialog, /setting/i)
    assert.match(dialog, /does not show whether a phone/i)
  })
})
