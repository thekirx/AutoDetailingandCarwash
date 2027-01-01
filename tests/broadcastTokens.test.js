import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BROADCAST_TOKENS,
  broadcastUnfillableTokens,
  firstNameOf,
  personalizeBroadcastText,
} from '../src/lib/notificationCopy.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')

/**
 * D-133: the Broadcast form offered {name} {plate} {service} {when} chips and the server
 * sent the text unchanged, so every customer read "Hi {name}". A mass message can only
 * fill what is true for every recipient: their name, the branch, the app link.
 */
describe('D-133: a broadcast never goes out with a raw {token}', () => {
  it('offers only the tokens a mass message can fill', () => {
    assert.deepEqual(BROADCAST_TOKENS.map((row) => row.token), ['{name}', '{branch}', '{appUrl}'])
  })

  it('names the tokens that cannot be filled for a whole audience', () => {
    assert.deepEqual(broadcastUnfillableTokens('Hi {name}', 'Your {plate} is ready at {when}'), ['{plate}', '{when}'])
    assert.deepEqual(broadcastUnfillableTokens('Hi {name}', 'Visit {branch}: {appUrl}'), [])
  })

  it('fills the name per person with the first name, and a friendly word when there is none', () => {
    assert.equal(firstNameOf('Maria Santos'), 'Maria')
    assert.equal(personalizeBroadcastText('Hi {name}!', { name: 'Maria Santos' }), 'Hi Maria!')
    assert.equal(personalizeBroadcastText('Hi {name}!', { name: '' }), 'Hi there!')
    assert.equal(personalizeBroadcastText('Hi {name}!', {}), 'Hi there!')
  })

  it('fills the branch and the app link, and leaves ordinary text alone', () => {
    assert.equal(personalizeBroadcastText('Come to {branch}', { branch: 'Bacoor' }), 'Come to Bacoor')
    assert.equal(personalizeBroadcastText('20% off this week', { name: 'Maria' }), '20% off this week')
  })

  it('the server refuses unfillable tokens and fills the name for each customer', () => {
    const src = read('server/notificationBroadcastApi.mjs')
    assert.match(src, /broadcastUnfillableTokens\(/, 'the send handler never checks the tokens')
    assert.match(src, /personalizeBroadcastText\(/, 'the send handler never fills a token')
  })

  it('the Broadcast form offers only the broadcast tokens on its Title and Message', () => {
    const page = read('src/pages/NotificationsPage.jsx')
    for (const id of ['bc-title', 'bc-body']) {
      const at = page.indexOf(`inputId="${id}"`)
      assert.ok(at > -1, `the chips for ${id} are gone`)
      const chips = page.slice(at, at + 260)
      assert.match(chips, /tokens=\{BROADCAST_TOKENS\}/, `the ${id} chips still offer every token`)
    }
  })
})
