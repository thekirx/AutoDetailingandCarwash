/**
 * Builds the "next steps" report from the three trackers in docs/system:
 *   DEFECTS.md   something is broken           (D-xxx, last column = status)
 *   SCENARIOS.md something must be proven      (A01…, last column = state)
 *   BACKLOG.md   something to build or redesign (B-xxx, last column = state)
 * Every open item lands in one bucket: mine (Claude can do it now), owner (needs a decision, key, phone or
 * action from the owner), deploy (fixed in code, not live yet) or closed. See docs/system/WORKFLOW.md.
 */

/** Rows of every markdown table in `md` whose first cell is an id; pipes inside `code` stay in their cell. */
export function parseTable(md) {
  const rows = []
  for (const line of md.split(/\r?\n/)) {
    if (!/^\|\s*[A-Z]-?\d{2,3}\s*\|/.test(line)) continue
    const cells = []
    let cell = ''
    let inCode = false
    for (const ch of line.trim().slice(1)) {
      if (ch === '`') inCode = !inCode
      if (ch === '|' && !inCode) { cells.push(cell.trim()); cell = '' } else cell += ch
    }
    rows.push(cells)
  }
  return rows
}

const last = (row) => (row[row.length - 1] || '').replace(/\*/g, '').trim().toLowerCase()

export function classifyDefect(row) {
  const s = last(row)
  // A fix whose database change waits for the owner's yes: the migration comes before the deploy (D-104).
  if (s.startsWith('fixed') && /waits for your yes/.test(s)) return 'owner'
  if (s.startsWith('fixed')) return /not yet deployed|next deploy/.test(s) ? 'deploy' : 'closed'
  if (/^decided/.test(s)) return 'closed' // a shop rule settled with no change to build (DECISIONS.md)
  if (/^watching/.test(s)) return 'closed' // cannot be reproduced, nothing to build: watched, not worked
  if (/^(owner|manual|you:|you )/.test(s)) return 'owner'
  return 'mine' // open, partly fixed, to measure, blank
}

export function classifyScenario(row) {
  const s = last(row).split(/\s/)[0]
  if (s === 'covered') return 'closed'
  if (['owner', 'blocked', 'manual'].includes(s)) return 'owner'
  return 'mine' // partial, gap
}

export function classifyBacklog(row) {
  const s = last(row)
  if (s.startsWith('done') || s.startsWith('dropped')) return 'closed'
  if (s.startsWith('ready') || s.startsWith('building')) return 'mine'
  return 'owner' // needs decision, idea, needs design
}

const sevRank = (row) => Number((row[2] || '').match(/S(\d)/)?.[1] || 9)

export function buildNextSteps({ defects = '', scenarios = '', backlog = '', inboxCount = 0 }) {
  const items = []
  for (const r of parseTable(defects)) items.push({ id: r[0], kind: 'defect', bucket: classifyDefect(r), rank: sevRank(r), what: r[3], status: r[r.length - 1] })
  for (const r of parseTable(backlog)) items.push({ id: r[0], kind: 'backlog', bucket: classifyBacklog(r), rank: 10, what: `${r[1]} · ${r[2]} · ${r[3]}`, status: r[r.length - 1] })
  for (const r of parseTable(scenarios)) items.push({ id: r[0], kind: 'scenario', bucket: classifyScenario(r), rank: 20, what: r[1], status: r[r.length - 1] })

  const pick = (b) => items.filter((x) => x.bucket === b).sort((a, z) => a.rank - z.rank)
  const mine = pick('mine')
  const owner = pick('owner')
  const deploy = pick('deploy')
  const share = (kind, doneBuckets) => {
    const xs = items.filter((x) => x.kind === kind)
    const done = xs.filter((x) => doneBuckets.includes(x.bucket) && !(kind === 'defect' && /^watching/i.test(String(x.status).trim())) && (kind !== 'scenario' || /^covered/i.test(String(x.status).replace(/\*/g, '').trim()))).length
    return { done, total: xs.length, pct: xs.length ? Math.round((100 * done) / xs.length) : 0 }
  }
  const progress = { scenarios: share('scenario', ['closed']), defects: share('defect', ['closed', 'deploy']), backlog: share('backlog', ['closed']) }
  const counts = { mine: mine.length, owner: owner.length, deploy: deploy.length, closed: items.length - mine.length - owner.length - deploy.length }

  const clip = (s, n = 150) => {
    const t = String(s || '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
    return t.length > n ? `${t.slice(0, n - 1)}…` : t
  }
  const list = (xs) => (xs.length ? xs.map((x) => `- **${x.id}** (${x.kind}) ${clip(x.what)} — _${clip(x.status, 70)}_`).join('\n') : '- none')
  const prompt = nextPrompt({ inboxCount, mine, owner, deploy, clip })
  const p = progress
  const text = [
    `Progress: scenarios proven ${p.scenarios.done} of ${p.scenarios.total} (${p.scenarios.pct}%) · defects fixed ${p.defects.done} of ${p.defects.total} (${p.defects.pct}%) · backlog done ${p.backlog.done} of ${p.backlog.total} (${p.backlog.pct}%)`,
    '',
    `Open: **${counts.mine}** I can do now · **${counts.owner}** need you · **${counts.deploy}** wait for a deploy · ${counts.closed} closed.`,
    '',
    '## 1. I can do now',
    'Worst first: defects by severity, then ready backlog, then scenarios still to prove.',
    '',
    list(mine),
    '',
    '## 2. Needs you',
    'A decision, a key, a sign-in, a phone, or an action in a dashboard.',
    '',
    list(owner),
    '',
    '## 3. Waiting for a deploy',
    'Fixed and tested in code; live once this branch is merged and deployed.',
    '',
    list(deploy),
    '',
    '## 4. Next prompt (paste this)',
    'Chosen for you: new inbox lines first, then what I can do now, then a deploy, then your decisions.',
    '',
    '```text',
    prompt,
    '```',
  ].join('\n')
  return { counts, progress, mine, owner, deploy, prompt, text }
}

const LOOP = 'Follow docs/system/WORKFLOW.md: prove it with a failing test first, fix it at the shared cause, run the gates, update the docs, then finish with npm run next. Decide without asking me; only stop for something that needs my key, my dashboard or my money.'

/** The one prompt to paste next, so a session never starts from a blank page. */
export function nextPrompt({ inboxCount = 0, mine = [], owner = [], deploy = [], clip = (x) => x }) {
  if (inboxCount > 0) return `I added ${inboxCount} line(s) to docs/system/INBOX.md. Sort each into DEFECTS or BACKLOG, then work them top to bottom. ${LOOP}`
  if (mine.length) return `Continue with ${mine[0].id} (${clip(mine[0].what, 90)}), then the rest of "I can do now" in docs/system/NEXT.md. ${LOOP}`
  if (deploy.length) return `Deploy the current branch to Vercel (I approve), then run npm run probe:envs and the live checks in docs/system/ENVIRONMENTS.md, mark the ${deploy.length} waiting fix(es) as live, and finish with npm run next.`
  // Only phone, dashboard or on-site steps left: nothing to answer, so run the health session instead of stalling on a question.
  const decisions = owner.filter((x) => /decision|needs design|idea/i.test(String(x.status)))
  if (owner.length && !decisions.length) return `Nothing is left that I can build; the ${owner.length} open item(s) are phone, dashboard or on-site steps in docs/system/OWNER-CHECKLIST.md. Fetch origin, run npm run ready (add -- --full before a release), fix anything that turns NO-GO test-first, re-run the live read-only walk on the Vercel link, update the docs, and finish with npm run next. Decide without asking me; my answers to the checklist, if any: <paste here>.`
  if (owner.length) return `My answer for ${owner[0].id} (${clip(owner[0].what, 90)}): <write your decision or paste the key/action here>. Apply it, test it, update the docs, then finish with npm run next.`
  return 'Nothing open: all closed. Run the release gates in docs/system/WORKFLOW.md and the live matrix, and report anything new.'
}
