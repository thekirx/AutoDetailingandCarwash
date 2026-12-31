/**
 * A tiny in-memory stand-in for Supabase (PostgREST + auth admin) and the BusyBee SMS API.
 *
 * It listens on 127.0.0.1 only, so a test that points SUPABASE_URL and
 * BUSYBEE_API_BASE_URL here can run the real server code (for example
 * `notifyBookingStatus`) and then read exactly what would have been written and sent,
 * without any network access and without touching the live project.
 *
 * Supported: GET with eq / neq / in / is filters, single-object Accept, POST insert,
 * PATCH, DELETE, auth admin getUserById, auth getUser(token) (tokens: { token: userId }), RPCs (rpcs: { name: (args) => data }),
 * BusyBee v2/v3 SendSMS with scripted outcomes.
 */
import http from 'node:http'

function stripQuotes(value) {
  return String(value).replace(/^"(.*)"$/, '$1')
}

function parseFilter(raw) {
  const dot = raw.indexOf('.')
  const op = raw.slice(0, dot)
  const arg = raw.slice(dot + 1)
  if (op === 'not') {
    // PostgREST negation, e.g. status=not.in.(completed,cancelled)
    return { op: 'not', inner: parseFilter(arg) }
  }
  if (op === 'in') {
    const inner = arg.replace(/^\(/, '').replace(/\)$/, '')
    return { op, values: inner ? inner.split(',').map(stripQuotes) : [] }
  }
  return { op, value: arg }
}

function matches(row, filters) {
  return filters.every(({ col, f }) => {
    const cell = row[col]
    if (f.op === 'not') return !matches(row, [{ col, f: f.inner }])
    if (f.op === 'eq') return String(cell) === f.value
    if (f.op === 'neq') return String(cell) !== f.value
    if (f.op === 'in') return f.values.includes(String(cell))
    if (f.op === 'is') return f.value === 'null' ? cell == null : String(cell) === f.value
    if (['gt', 'gte', 'lt', 'lte'].includes(f.op)) {
      if (cell == null) return false
      // Numbers compare as numbers; dates and timestamps (ISO text) compare as text.
      const num = Number(f.value)
      const c = Number.isFinite(num) && typeof cell === 'number' ? cell - num : String(cell).localeCompare(f.value)
      return f.op === 'gt' ? c > 0 : f.op === 'gte' ? c >= 0 : f.op === 'lt' ? c < 0 : c <= 0
    }
    // An operator this fake does not know must not silently match every row.
    throw new Error(`fakeBackend: unsupported filter operator "${f.op}" on ${col}`)
  })
}

/**
 * `unique`: { table: ['column', ...] } — single-column unique indexes. An insert that repeats a
 * non-null value is refused like Postgres does (409, code 23505), so code that relies on the
 * database to stop duplicates is tested against that refusal.
 */
export async function startFakeBackend({ tables = {}, users = {}, unique = {}, tokens = {}, rpcs = {} } = {}) {
  const state = {
    tables: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.map((r) => ({ ...r }))])),
    users,
    unique,
    tokens,
    rpcs,
    sms: [],
    smsMode: 'ok', // 'ok' | 'ip_blocked' | 'http_500'
    smsDelayMs: 0, // BusyBee answers this much later (D-113: the shop must not wait on the text)
    requests: [],
  }

  const table = (name) => (state.tables[name] ||= [])

  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const url = new URL(req.url, 'http://127.0.0.1')
      const raw = Buffer.concat(chunks).toString('utf8')
      const body = raw ? safeJson(raw) : null
      state.requests.push({ method: req.method, path: url.pathname, urlLength: req.url.length, at: Date.now() })
      const send = (status, payload, headers = {}) => {
        res.writeHead(status, { 'content-type': 'application/json', ...headers })
        res.end(payload === undefined ? '' : JSON.stringify(payload))
      }

      // BusyBee
      if (url.pathname === '/api/v2/SendSMS' || url.pathname === '/api/v3/SendSMS') {
        const mobile = body?.MobileNumbers ?? body?.mobileNumbers
        const message = body?.Message ?? body?.message
        state.sms.push({ path: url.pathname, mobile: String(mobile), message: String(message), unicode: Boolean(body?.Is_Unicode ?? body?.is_Unicode) })
        if (state.smsMode === 'http_500') {
          res.writeHead(500, { 'content-type': 'text/plain' })
          res.end('upstream exploded')
          return
        }
        const answer = () => {
          if (state.smsMode === 'ip_blocked') return send(200, { ErrorCode: 11, ErrorDescription: 'Unauthorized IP' })
          return send(200, { ErrorCode: 0, ErrorDescription: 'Success', Data: [{ MessageId: `fake-${state.sms.length}` }] })
        }
        if (state.smsDelayMs) return void setTimeout(answer, state.smsDelayMs)
        return answer()
      }

      // Supabase auth admin
      const authUser = url.pathname.match(/^\/auth\/v1\/admin\/users\/([^/]+)$/)
      if (authUser) {
        const user = state.users[authUser[1]]
        if (!user) return send(404, { message: 'User not found' })
        return send(200, { id: authUser[1], aud: 'authenticated', ...user })
      }

      // Supabase auth: who owns this sign-in token
      if (url.pathname === '/auth/v1/user') {
        const token = String(req.headers.authorization || '').replace(/^Bearer /, '')
        const id = state.tokens[token]
        if (!id) return send(401, { message: 'invalid JWT' })
        return send(200, { id, aud: 'authenticated', ...(state.users[id] || {}) })
      }

      // PostgREST RPC
      const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([^/]+)$/)
      if (rpc) {
        const fn = state.rpcs[rpc[1]]
        if (!fn) return send(404, { message: `fake backend: no rpc ${rpc[1]}` })
        return send(200, fn(body || {}))
      }

      // PostgREST
      const rest = url.pathname.match(/^\/rest\/v1\/([^/]+)$/)
      if (!rest) return send(404, { message: `fake backend: no route for ${req.method} ${url.pathname}` })
      const name = rest[1]
      const filters = []
      for (const [col, val] of url.searchParams) {
        if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(col)) continue
        filters.push({ col, f: parseFilter(val) })
      }

      if (req.method === 'GET') {
        let rows = table(name).filter((r) => matches(r, filters))
        const limit = url.searchParams.get('limit')
        if (limit) rows = rows.slice(0, Number(limit))
        const accept = String(req.headers.accept || '')
        if (accept.includes('vnd.pgrst.object')) {
          if (rows.length !== 1) return send(406, { code: 'PGRST116', details: `The result contains ${rows.length} rows`, message: 'JSON object requested, multiple (or no) rows returned' })
          return send(200, rows[0])
        }
        return send(200, rows, { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` })
      }
      if (req.method === 'POST') {
        const incoming = Array.isArray(body) ? body : [body]
        const stamped = incoming.map((r, i) => ({ id: r?.id ?? `${name}-${table(name).length + i + 1}`, ...r }))
        for (const col of [...(state.unique[name] || []), 'id']) {
          const seen = new Set(table(name).map((r) => r[col]).filter((v) => v != null))
          for (const r of stamped) {
            if (r[col] == null) continue
            if (seen.has(r[col])) {
              return send(409, { code: '23505', message: `duplicate key value violates unique constraint "${name}_${col}_key"`, details: `Key (${col})=(${r[col]}) already exists.` })
            }
            seen.add(r[col])
          }
        }
        table(name).push(...stamped)
        const wantsRows = String(req.headers.prefer || '').includes('return=representation')
        // .insert().select().single() asks for one object back, as PostgREST answers it.
        if (wantsRows && String(req.headers.accept || '').includes('vnd.pgrst.object') && stamped.length === 1) return send(201, stamped[0])
        return wantsRows ? send(201, stamped) : send(201)
      }
      if (req.method === 'PATCH') {
        const hit = table(name).filter((r) => matches(r, filters))
        for (const r of hit) Object.assign(r, body)
        return send(200, hit)
      }
      if (req.method === 'DELETE') {
        const keep = table(name).filter((r) => !matches(r, filters))
        state.tables[name] = keep
        return send(204)
      }
      return send(405, { message: 'fake backend: method not supported' })
    })
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    url: `http://127.0.0.1:${port}`,
    state,
    table,
    reset() {
      state.sms.length = 0
      state.requests.length = 0
      state.smsMode = 'ok'
      state.smsDelayMs = 0
      for (const name of ['sms_events', 'user_notifications']) state.tables[name] = []
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

function safeJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
