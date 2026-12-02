/**
 * Push auth matrix (staff required for send) — uses fake DB & sender so tests never send real alerts.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { handleSendPushRequest } from '../server/pushApi.mjs'

function makeFakeEnv() {
  const pushCalls = []
  const inboxInserts = []
  const targetLookupCalls = []

  const fakeDb = {
    auth: {
      async getUser(token) {
        if (token === 'token-admin') return { data: { user: { id: 'u-admin' } }, error: null }
        if (token === 'token-tl') return { data: { user: { id: 'u-tl' } }, error: null }
        return { data: { user: null }, error: { message: 'Invalid token' } }
      },
    },
    from(table) {
      if (table === 'staff_profiles') {
        let uid = null
        return {
          select() {
            return this
          },
          eq(col, val) {
            if (col === 'id') uid = val
            return this
          },
          async maybeSingle() {
            if (uid === 'u-admin') return { data: { id: 'u-admin', role: 'admin', is_active: true }, error: null }
            if (uid === 'u-tl') return { data: { id: 'u-tl', role: 'team_lead', is_active: true }, error: null }
            return { data: null, error: null }
          },
        }
      }
      if (table === 'user_notifications') {
        return {
          async insert(rows) {
            inboxInserts.push(...rows)
            return { error: null }
          },
        }
      }
      throw new Error(`Unexpected fake DB table: ${table}`)
    },
  }

  return {
    pushCalls,
    inboxInserts,
    targetLookupCalls,
    deps: {
      serviceKey: 'fake-service-role-key',
      admin: () => fakeDb,
      async resolvePushTargets(targets) {
        targetLookupCalls.push(targets)
        return ['u-admin']
      },
      async sendWebPushToUsers(payload) {
        pushCalls.push(payload)
        return { sent: payload.userIds.length, failed: 0 }
      },
    },
  }
}

function mockReq(method, body, headers = {}) {
  return {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body,
  }
}

function mockRes() {
  const out = { statusCode: 200, headers: {}, body: null }
  return {
    out,
    get statusCode() {
      return out.statusCode
    },
    set statusCode(v) {
      out.statusCode = v
    },
    setHeader(k, v) {
      out.headers[k] = v
    },
    end(payload) {
      out.body = payload
    },
  }
}

async function call(body, headers = {}, deps) {
  const req = mockReq('POST', body, headers)
  const res = mockRes()
  await handleSendPushRequest(req, res, deps)
  const json = JSON.parse(res.out.body || '{}')
  return { status: res.out.statusCode, json }
}

const fake = makeFakeEnv()

{
  const r = await call(
    {
      targets: [{ userId: '11111111-1111-1111-1111-111111111111' }],
      title: 't',
      body: 'b',
    },
    {},
    fake.deps,
  )
  assert.equal(r.status, 403, `anon+userId expected 403 got ${r.status}`)
}

{
  const r = await call(
    {
      targets: [{ roles: ['admin'] }],
      title: 'Ops ping',
      body: 'Fan-out probe',
      url: '/operations',
      tag: 'probe-ops',
    },
    {},
    fake.deps,
  )
  assert.equal(r.status, 403, `anon+roles expected 403 got ${r.status}`)
}

{
  const r = await call(
    {
      targets: [{ roles: ['admin'] }],
      title: 'Ops ping',
      body: 'Service fan-out probe',
      url: '/operations',
      tag: 'probe-ops-service',
    },
    { authorization: 'Bearer fake-service-role-key' },
    fake.deps,
  )
  assert.equal(r.status, 200, `service+roles expected 200 got ${r.status} ${JSON.stringify(r.json)}`)
  assert.equal(r.json.ok, true)
  assert.equal(fake.pushCalls.length, 1, 'must route through injected fake sender')
  assert.equal(fake.inboxInserts.length, 1, 'must insert inbox row in fake DB')
}

{
  const r = await call(
    {
      targets: [{ userId: '22222222-2222-2222-2222-222222222222' }],
      title: 'Denied',
      body: 'Team lead cannot direct-target userId',
    },
    { authorization: 'Bearer token-tl' },
    fake.deps,
  )
  assert.equal(r.status, 403, `team_lead+userId expected 403 got ${r.status}`)
}

{
  const r = await call({ selfTest: true, title: 't', body: 'b' }, {}, fake.deps)
  assert.equal(r.status, 401, `anon selfTest expected 401 got ${r.status}`)
}

// Guard against ever re-adding .env file loading or live service keys to pushAuth test
const selfSrc = readFileSync(new URL('./pushAuth.test.js', import.meta.url), 'utf8')
assert.doesNotMatch(selfSrc, new RegExp('\\.env\\.local|process\\.env\\.SUPABASE_' + 'SERVICE_ROLE_KEY'))

console.log('push auth matrix: ok')
