// The end-of-prompt "next steps" report is built from the three trackers (DEFECTS, SCENARIOS, BACKLOG).
// It must sort every open item by who has to act, and never report a fixed or covered one as open.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTable, classifyDefect, classifyScenario, classifyBacklog, buildNextSteps } from '../scripts/qa/nextSteps.mjs'

const DEFECTS = `
| ID | Area | Sev | Problem | Proving test | Status |
|---|---|---|---|---|---|
| D-001 | dep | S2 | old lib | \`npm audit\` | fixed |
| D-004 | validation | S3 | phone check is length-only (a \`|\` in code stays in its cell) | \`tests/x.test.js\` (todo) | open |
| D-005 | privacy | S3 | public staff list | probe | owner decision |
| D-017 | dates | S4 | raw dates | test | fixed (not yet deployed) |
| D-053 | push | S3 | 3 of 46 enrolled | — | manual: each staff member taps once |
| D-054 | db | S3 | token refused | — | you: create a new token |
| D-076 | speed | S2 | slow | spec | partly fixed · guard |
`

const SCENARIOS = `
| ID | Scenario | Who | Expected | Proof | State |
|---|---|---|---|---|---|
| A01 | Sign in | customer | works | \`tests/a.test.js\` | covered |
| A04 | Phone code | customer | one login | test | partial |
| C10 | Void a sale | owner | n/a | — | owner |
| G10 | Push on iPhone | owner | shown | doc | manual |
| K09 | Vercel link | — | as local | needs key | blocked |
| K20 | New thing | — | x | — | gap |
`

const BACKLOG = `
| ID | Kind | Page | Need | Evidence | Decision | State |
|---|---|---|---|---|---|---|
| B-001 | missing button | /operations/queue | Team Lead cancel on redo | D-067 | owner | needs decision |
| B-002 | redesign | /signin | calmer error | walk | approved 25 Dec | ready |
| B-003 | feature | /account | invites | D-045 | — | done |
`

test('a table row keeps a pipe that sits inside backticks in its own cell', () => {
  const rows = parseTable(DEFECTS)
  const d4 = rows.find((r) => r[0] === 'D-004')
  assert.equal(d4.length, 6)
  assert.equal(d4[5], 'open')
})

test('defects are sorted by who must act; fixed ones are closed, undeployed fixes wait for a deploy', () => {
  const by = Object.fromEntries(parseTable(DEFECTS).map((r) => [r[0], classifyDefect(r)]))
  assert.deepEqual(by, {
    'D-001': 'closed', 'D-004': 'mine', 'D-005': 'owner', 'D-017': 'deploy',
    'D-053': 'owner', 'D-054': 'owner', 'D-076': 'mine',
  })
})

test('scenarios: covered is done, partial and gap are mine, owner / blocked / manual need the owner', () => {
  const by = Object.fromEntries(parseTable(SCENARIOS).map((r) => [r[0], classifyScenario(r)]))
  assert.deepEqual(by, { A01: 'closed', A04: 'mine', C10: 'owner', G10: 'owner', K09: 'owner', K20: 'mine' })
})

test('backlog: "ready" is mine to build, "needs decision" is the owner\'s, "done" is closed', () => {
  const by = Object.fromEntries(parseTable(BACKLOG).map((r) => [r[0], classifyBacklog(r)]))
  assert.deepEqual(by, { 'B-001': 'owner', 'B-002': 'mine', 'B-003': 'closed' })
})

test('the report lists my work first, then the owner\'s, then what waits for a deploy, with counts', () => {
  const r = buildNextSteps({ defects: DEFECTS, scenarios: SCENARIOS, backlog: BACKLOG })
  assert.deepEqual(r.counts, { mine: 5, owner: 7, deploy: 1, closed: 3 })
  assert.deepEqual(r.mine.map((x) => x.id), ['D-076', 'D-004', 'B-002', 'A04', 'K20'])
  assert.ok(r.text.indexOf('## 1. I can do now') < r.text.indexOf('## 2. Needs you'))
  assert.ok(r.text.indexOf('## 2. Needs you') < r.text.indexOf('## 3. Waiting for a deploy'))
})

// The report ends with ONE prompt the owner can paste, so no session starts from a blank page or loops on a question.
test('the report ends with a ready-to-paste next prompt, chosen by priority', () => {
  const first = buildNextSteps({ defects: DEFECTS, scenarios: SCENARIOS, backlog: BACKLOG })
  assert.match(first.text, /## 4\. Next prompt/)
  assert.match(first.prompt, /WORKFLOW\.md/)
  assert.ok(first.prompt.includes(first.mine[0].id), 'it names the top item I can do now')
  assert.match(first.prompt, /without asking|don't ask|do not ask/i, 'it tells the session to decide and go')

  const inbox = buildNextSteps({ defects: DEFECTS, scenarios: SCENARIOS, backlog: BACKLOG, inboxCount: 2 })
  assert.match(inbox.prompt, /INBOX\.md/, 'new inbox lines come first')

  const onlyDeploy = buildNextSteps({ defects: '| ID | A | S | P | T | Status |\n|---|---|---|---|---|---|\n| D-001 | a | S3 | p | t | fixed (not yet deployed) |', scenarios: '', backlog: '' })
  assert.match(onlyDeploy.prompt, /deploy/i)

  const onlyOwner = buildNextSteps({ defects: '| ID | A | S | P | T | Status |\n|---|---|---|---|---|---|\n| D-005 | privacy | S3 | public list | probe | owner decision |', scenarios: '', backlog: '' })
  assert.ok(onlyOwner.prompt.includes('D-005'), 'with nothing left for me it asks for the owner decision by id')

  // Only phone, dashboard or on-site steps left (no decision to give): the session must not stall asking for an answer.
  const onlyHuman = buildNextSteps({ defects: '| ID | A | S | P | T | Status |\n|---|---|---|---|---|---|\n| D-053 | push | S2 | few staff enrolled | — | manual: each staff member taps once |', scenarios: '', backlog: '' })
  assert.match(onlyHuman.prompt, /npm run ready/, 'it runs the health check instead of waiting')
  assert.match(onlyHuman.prompt, /OWNER-CHECKLIST\.md/)
  assert.doesNotMatch(onlyHuman.prompt, /My answer for/, 'it does not ask for an answer nobody can give')

  const none = buildNextSteps({ defects: '', scenarios: '', backlog: '' })
  assert.match(none.prompt, /nothing open|all closed/i)
})

// "How far along are we?" must be answerable from NEXT.md alone, from the same three trackers, never from memory.
test('the report states overall progress: scenarios proven, defects fixed, backlog done, with percentages', () => {
  const r = buildNextSteps({ defects: DEFECTS, scenarios: SCENARIOS, backlog: BACKLOG })
  assert.deepEqual(r.progress.scenarios, { done: 1, total: 6, pct: 17 })
  assert.deepEqual(r.progress.defects, { done: 2, total: 7, pct: 29 })
  assert.deepEqual(r.progress.backlog, { done: 1, total: 3, pct: 33 })
  assert.match(r.text, /Progress: scenarios proven 1 of 6 \(17%\) · defects fixed 2 of 7 \(29%\) · backlog done 1 of 3 \(33%\)/)
  assert.ok(r.text.indexOf('Progress:') < r.text.indexOf('## 1. I can do now'))
})

test('progress with empty trackers does not divide by zero', () => {
  const r = buildNextSteps({})
  assert.deepEqual(r.progress.scenarios, { done: 0, total: 0, pct: 0 })
})

// A defect that cannot be reproduced and has nothing to build is watched, not worked: it must not become the next prompt
// forever (the loop rule), and it must not count as fixed in the progress figure.
test('a watched defect is closed for planning but not counted as fixed', () => {
  const d = '| ID | A | S | P | T | Status |\n|---|---|---|---|---|---|\n| D-001 | a | S4 | p | t | watching: reopen if seen again |\n| D-002 | a | S4 | p | t | fixed |'
  const r = buildNextSteps({ defects: d })
  assert.equal(r.counts.mine, 0)
  assert.deepEqual(r.progress.defects, { done: 1, total: 2, pct: 50 })
})

test('a fix whose database change waits for the owner counts as needing the owner, not a deploy', () => {
  // Deploying screens before their migration shows buttons the database refuses, so the owner's yes comes first.
  assert.equal(classifyDefect(['D-900', 'access', 'S2', 'x', 't', '**fixed 28 Dec, owner rule** (not live yet: the migration waits for your yes, then the screens deploy)']), 'owner')
  assert.equal(classifyDefect(['D-901', 'phone', 'S2', 'x', 't', '**fixed 28 Dec, decided by Claude (not yet deployed)**: the offline cache keeps the app only']), 'deploy')
})

test('a row decided as "keep as is" is closed, not left as work', () => {
  assert.equal(classifyDefect(['D-902', 'pay', 'S3', 'x', 't', '**decided 28 Dec by Claude: keep as is** (the discount is the shop\'s choice)']), 'closed')
})
