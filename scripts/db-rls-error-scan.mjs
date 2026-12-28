// Read-only: scan production logs for the RLS / permission errors real users hit in the app.
// Uses the Supabase Management API logs endpoint with the PAT kept in ~/.hakum-qa/supabase-pat.txt
// (never printed). Usage: node scripts/db-rls-error-scan.mjs [hours<=24]
// Exit code 1 when any row-level-security or permission error is found, 0 when clean.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'

const REF = 'lybxhpzzqqyqswvuwpxv'
const token = readFileSync(homedir() + '/.hakum-qa/supabase-pat.txt', 'utf8').trim()
const hours = Math.min(24, Math.max(1, Number(process.argv[2]) || 24))
const end = new Date()
const start = new Date(end - hours * 3600e3)

async function logs(sql) {
  const qs = new URLSearchParams({ sql, iso_timestamp_start: start.toISOString(), iso_timestamp_end: end.toISOString() })
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/analytics/endpoints/logs?${qs}`, { headers: { Authorization: `Bearer ${token}` } })
  const body = await r.json().catch(() => ({}))
  if (!r.ok || body.error) throw new Error(`logs ${r.status}: ${JSON.stringify(body.error || body).slice(0, 300)}`)
  return body.result || []
}

const clip = (s, n = 140) => String(s ?? '').replace(/\s+/g, ' ').replace(/\$\d+/g, '$').slice(0, n)
function group(rows, keyOf) {
  const g = new Map()
  for (const r of rows) { const k = keyOf(r); g.set(k, (g.get(k) || 0) + 1) }
  return [...g.entries()].sort((a, b) => b[1] - a[1])
}

// 42501 insufficient_privilege (includes "new row violates row-level security policy"),
// 42P17 infinite recursion in a policy, 42883 missing function (often a policy helper), 57014 statement timeout.
const pg = await logs(`select timestamp, log_attributes['parsed.sql_state_code'] as code,
  log_attributes['parsed.user_name'] as who, log_attributes['parsed.application_name'] as app, event_message as msg, log_attributes['parsed.query'] as q
  from logs where source = 'postgres_logs'
  and log_attributes['parsed.sql_state_code'] in ('42501','42P17','42883','57014')
  order by timestamp desc limit 1000`)

// API responses refused for a signed-in or anonymous caller on the data API.
const edge = await logs(`select timestamp, toInt32OrZero(log_attributes['response.status_code']) as status,
  log_attributes['request.method'] as method, log_attributes['request.path'] as path,
  log_attributes['request.headers.user_agent'] as ua
  from logs where source = 'edge_logs'
  and toInt32OrZero(log_attributes['response.status_code']) in (401, 403)
  and (log_attributes['request.path'] like '/rest/v1/%' or log_attributes['request.path'] like '/storage/v1/%')
  order by timestamp desc limit 1000`)

// How much real browser traffic the window had, so "0 errors" can be read against it.
const [volume] = await logs(`select count(*) as n, countIf(toInt32OrZero(log_attributes['response.status_code']) >= 500) as s5xx
  from logs where source = 'edge_logs' and log_attributes['request.path'] like '/rest/v1/%'
  and not match(lower(log_attributes['request.headers.user_agent']), '^(node|undici|curl)') limit 1`)

// Tooling, not the app: the Management API's read-only SQL (application "mgmt-api") and node scripts
// (user agent "node", e.g. the anon-refusal probe, which is meant to be refused). A Postgres error within
// 3 s of a tooling request is counted as tooling too.
const toolingEdge = edge.filter((r) => /^(node|undici|curl)/i.test(String(r.ua || '')))
const toolTimes = toolingEdge.map((r) => Date.parse(r.timestamp))
const nearTooling = (r) => toolTimes.some((t) => Math.abs(Date.parse(r.timestamp) - t) <= 3000)
const isRls = (r) => r.code === '42501' || r.code === '42P17' || r.code === '42883'
const tooling = pg.filter((r) => isRls(r) && (r.app === 'mgmt-api' || nearTooling(r)))
const rls = pg.filter((r) => isRls(r) && !tooling.includes(r))
const appEdge = edge.filter((r) => !toolingEdge.includes(r))
const timeouts = pg.filter((r) => r.code === '57014')

console.log(`window: last ${hours} h (${start.toISOString()} → ${end.toISOString()})`)
console.log(`browser data-API requests: ${volume?.n ?? '?'} (5xx: ${volume?.s5xx ?? '?'})`)
console.log(`from tooling (my SQL and probes, ignored): ${tooling.length} Postgres, ${toolingEdge.length} API`)
console.log(`postgres permission/RLS errors from the app (42501/42P17/42883): ${rls.length}`)
for (const [k, n] of group(rls, (r) => `${r.code} ${r.who} | ${clip(r.msg, 90)} | ${clip(r.q, 90)}`).slice(0, 15)) console.log(`  ${n}x ${k}`)
console.log(`data API 401/403 responses from browsers (/rest, /storage): ${appEdge.length}`)
for (const [k, n] of group(appEdge, (r) => `${r.status} ${r.method} ${clip(r.path, 80)}`).slice(0, 15)) console.log(`  ${n}x ${k}`)
console.log(`statement timeouts (57014, load not RLS): ${timeouts.length}`)
for (const [k, n] of group(timeouts, (r) => `${r.who} | ${clip(r.q, 110)}`).slice(0, 8)) console.log(`  ${n}x ${k}`)
if (timeouts.length) console.log(`  first ${timeouts.at(-1).timestamp} · last ${timeouts[0].timestamp}`)
if (rls.length || appEdge.length) console.log(`  newest RLS error: ${[...rls, ...appEdge].map((r) => r.timestamp).sort().at(-1)}`)

const verdict = rls.length === 0 && appEdge.length === 0
console.log(verdict ? 'verdict: no RLS or permission errors in real traffic' : 'verdict: RLS / permission errors found, see above')
process.exitCode = verdict ? 0 : 1
