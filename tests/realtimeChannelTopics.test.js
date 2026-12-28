/**
 * D-110: the POS counter never heard a car arrive. Screens remove and re-add their live channel when an effect
 * re-runs; removeChannel is asynchronous, and realtime-js hands back the still-closing channel when the same topic
 * is asked for again. The re-added listeners went onto that dying channel, so the screen had no live updates
 * (no new car at POS, no "ready for payment" voice) until a reload. Every channel now gets its own topic.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { withUniqueChannelTopics } from '../src/lib/uniqueChannels.js'

const client = () => createClient('http://127.0.0.1:1', 'anon-key-for-tests', { auth: { persistSession: false, autoRefreshToken: false } })

describe('live channels (D-110)', () => {
  it('the library returns the existing channel for a reused topic (the cause)', () => {
    const db = client()
    const leaving = db.channel('pos-bacoor')
    assert.equal(db.channel('pos-bacoor'), leaving)
  })

  it('a re-added channel is a new one, even while the old one is still leaving', () => {
    const db = withUniqueChannelTopics(client())
    const leaving = db.channel('pos-bacoor')
    const fresh = db.channel('pos-bacoor')
    assert.notEqual(fresh, leaving)
    assert.notEqual(fresh.topic, leaving.topic)
    assert.match(fresh.topic, /^realtime:pos-bacoor:/)
    assert.equal(leaving.topic, 'realtime:pos-bacoor', 'the first channel keeps its plain name')
  })

  it('keeps the options and the rest of the client', () => {
    const db = withUniqueChannelTopics(client())
    const ch = db.channel('x', { config: { broadcast: { self: true } } })
    assert.equal(ch.params.config.broadcast.self, true)
    assert.equal(typeof db.from, 'function')
    assert.equal(typeof db.removeChannel, 'function')
  })

  it('the app client uses it, and no screen relies on a shared topic (no broadcast or presence)', () => {
    assert.match(fs.readFileSync('src/lib/supabase.js', 'utf8'), /withUniqueChannelTopics\(createClient\(/)
    const files = fs.readdirSync('src', { recursive: true }).filter((f) => /\.(jsx?|mjs)$/.test(f))
    for (const f of files) {
      const src = fs.readFileSync(`src/${f}`, 'utf8')
      assert.doesNotMatch(src, /\.on\(\s*['"](broadcast|presence)['"]/, `${f} uses broadcast/presence, which needs a shared topic`)
    }
  })
})
