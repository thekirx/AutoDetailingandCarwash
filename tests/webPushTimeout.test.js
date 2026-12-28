/**
 * One dead phone must not freeze the shop.
 *
 * Found live (24 Dec): after a Team Lead added a car, /api/notify-booking sent the SMS and wrote the staff
 * notices, then never answered; the Team Lead's screen stayed on "Create Queue Ticket". Web push was sent
 * with no time limit, so a push service that accepts the connection and never replies held the whole
 * request open.
 *
 * The "push service" here is a local TCP socket that accepts and never answers (127.0.0.1 only).
 */
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import net from 'node:net'
import { after, before, describe, it } from 'node:test'
import webpush from 'web-push'
import { startFakeBackend } from './helpers/fakeBackend.js'

const ENV_KEYS = ['SUPABASE_URL', 'VITE_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']
const saved = {}
let fake
let silent
let sendWebPushToUsers
const USER = '33333333-3333-4333-8333-333333333333'

function subscription(endpoint) {
  const ecdh = crypto.createECDH('prime256v1')
  ecdh.generateKeys()
  return {
    id: 'sub-silent',
    user_id: USER,
    endpoint,
    p256dh: ecdh.getPublicKey().toString('base64url'),
    auth: crypto.randomBytes(16).toString('base64url'),
    user_agent: 'test',
  }
}

before(async () => {
  for (const k of ENV_KEYS) saved[k] = process.env[k]
  const sockets = new Set()
  silent = net.createServer((s) => { sockets.add(s) }) // accepts, never replies (not even TLS)
  silent.sockets = sockets
  await new Promise((r) => silent.listen(0, '127.0.0.1', r))
  fake = await startFakeBackend({
    tables: { push_subscriptions: [subscription(`https://127.0.0.1:${silent.address().port}/push/silent`)] },
  })
  const keys = webpush.generateVAPIDKeys()
  process.env.SUPABASE_URL = fake.url
  process.env.VITE_SUPABASE_URL = fake.url
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-key'
  process.env.VAPID_PUBLIC_KEY = keys.publicKey
  process.env.VAPID_PRIVATE_KEY = keys.privateKey
  ;({ sendWebPushToUsers } = await import('../server/webPush.mjs'))
})

after(async () => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k]
    else process.env[k] = saved[k]
  }
  for (const s of silent.sockets) s.destroy()
  silent.close()
  await fake?.close()
})

describe('web push to a device whose push service never answers', () => {
  it('gives up within 10 seconds and reports the failure, instead of hanging', async () => {
    const started = Date.now()
    const out = await Promise.race([
      sendWebPushToUsers({ userIds: [USER], title: 't', body: 'b', url: '/' }),
      new Promise((r) => setTimeout(() => r('HUNG'), 15_000)),
    ])
    assert.notEqual(out, 'HUNG', 'still waiting after 15 s')
    assert.ok(Date.now() - started < 10_500, `took ${Date.now() - started} ms`)
    assert.equal(out.sent, 0)
    assert.equal(out.failed, 1)
  })
})
