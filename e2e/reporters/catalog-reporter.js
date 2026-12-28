// Turns every run into documentation:
//   - <gallery>/index.html + records.json: every screenshot grouped by persona and page, failures first
//     (outside git: screenshots can show customer phone numbers)
//   - with E2E_DOCS=1 (npm run e2e:docs): docs/system/ROUTES.md, docs/system/pages/*.md, docs/system/COVERAGE.md
//     regenerated from the route catalog, the permission matrix and what the walk actually found.
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { routeCatalog, walkableRoutes } from '../lib/routeCatalog.js'
import { personas, mayOpen, screensFor, KNOWN_BRANCHES } from '../lib/personas.js'
import { galleryDir, slug } from '../lib/inspect.js'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const md = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\n/g, ' ')

export default class CatalogReporter {
  constructor() { this.records = []; this.results = { passed: 0, failed: 0, skipped: 0, timedOut: 0, interrupted: 0 } }

  onTestEnd(test, result) {
    this.results[result.status] = (this.results[result.status] || 0) + 1
    // Recent Playwright versions copy runtime annotations onto both objects; read each record once.
    const seen = new Set()
    for (const a of test.annotations.concat(result.annotations || [])) {
      if (seen.has(a.description)) continue
      seen.add(a.description)
      if (a.type !== 'record') continue
      try {
        const r = JSON.parse(a.description)
        if (result.status !== 'passed' && r.result !== 'FAIL') { r.result = 'FAIL'; r.fails = [...(r.fails || []), (result.error?.message || result.status).split('\n')[0].slice(0, 200)] }
        this.records.push(r)
      } catch { /* not ours */ }
    }
  }

  onEnd() {
    if (!this.records.length && process.env.E2E_DOCS !== '1') return
    const dir = galleryDir()
    const prev = fs.existsSync(path.join(dir, 'records.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'records.json'), 'utf8')) : []
    // Merge with earlier partial runs of the same day/target: newest record per persona+route+device wins.
    const key = (r) => `${r.persona}|${r.url}|${r.device}`
    // Drop earlier records for a persona+route the current gates no longer allow (e.g. a gate was tightened),
    // so the gallery and COVERAGE.md never report a screen that role can't open any more.
    const gates = new Map(routeCatalog().map((r) => [r.path, r.gate]))
    const byId = new Map(personas({ perBranch: true }).map((p) => [p.id, p]))
    const stillAllowed = (r) => {
      const p = byId.get(r.persona)
      if (!p?.role || p.role === 'customer' || !gates.has(r.route)) return true
      return mayOpen(p, gates.get(r.route))
    }
    const merged = new Map(prev.filter(stillAllowed).map((r) => [key(r), r]))
    for (const r of this.records) merged.set(key(r), r)
    const all = [...merged.values()]
    fs.writeFileSync(path.join(dir, 'records.json'), JSON.stringify(all, null, 1))
    fs.writeFileSync(path.join(dir, 'index.html'), gallery(all))
    console.log(`\n[catalog] ${this.records.length} page records this run, ${all.length} in today's gallery: ${path.join(dir, 'index.html')}`)
    if (process.env.E2E_DOCS === '1') writeDocs(all)
  }
}

function gallery(records) {
  const order = { FAIL: 0, WARN: 1, PASS: 2 }
  const sorted = [...records].sort((a, b) => (order[a.result] ?? 3) - (order[b.result] ?? 3) || a.persona.localeCompare(b.persona) || a.route.localeCompare(b.route))
  const counts = sorted.reduce((c, r) => ({ ...c, [r.result]: (c[r.result] || 0) + 1 }), {})
  const card = (r) => `
  <figure class="${esc(r.result)}" data-persona="${esc(r.persona)}" data-device="${esc(r.device)}">
    <a href="${esc(r.screenshot)}" target="_blank"><img loading="lazy" src="${esc(r.screenshot)}" alt="${esc(r.label)} — ${esc(r.route)}"></a>
    <figcaption><b>${esc(r.result)}</b> ${esc(r.label)} · <code>${esc(r.url)}</code> · ${esc(r.device)}
      ${(r.fails || []).length ? `<ul class="f">${r.fails.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
      <details><summary>${(r.controls || []).length} controls · ${(r.clicked || []).length} pressed · ${(r.skipped || []).length} not pressed · ${r.unnamed || 0} unnamed${r.axe === null ? ' · axe not installed' : ` · axe ${(r.axe || []).length}`}</summary>
        <p>Pressed: ${esc((r.clicked || []).join(' · ') || '—')}</p><p>Not pressed (destructive/disabled): ${esc((r.skipped || []).join(' · ') || '—')}</p>
        ${(r.problems || []).length ? `<p>Network/console: ${esc(r.problems.map((p) => `${p.kind}: ${p.text}`).join(' | '))}</p>` : ''}
        ${(r.axe || []).length ? `<p>axe: ${esc(r.axe.map((v) => `${v.impact} ${v.id} (${v.nodes})`).join(' · '))}</p>` : ''}
      </details></figcaption>
  </figure>`
  const personasSeen = [...new Set(sorted.map((r) => r.persona))].sort()
  const devices = [...new Set(sorted.map((r) => r.device))].sort()
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hakum test gallery</title>
<style>body{font:14px system-ui,sans-serif;margin:16px;background:#f6f6f4;color:#1b1b1b}h1{font-size:20px}
.bar{position:sticky;top:0;background:#f6f6f4;padding:8px 0;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
figure{margin:0;background:#fff;border:1px solid #ddd;border-radius:8px;overflow:hidden}figure.FAIL{border:2px solid #c62828}figure.WARN{border:2px solid #e0a800}
img{width:100%;height:260px;object-fit:cover;object-position:top;display:block;background:#eee}figcaption{padding:8px}code{font-size:12px}.f{color:#c62828;margin:4px 0;padding-left:18px}</style>
<h1>Hakum test gallery — ${esc(new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' }))}</h1>
<div class="bar"><b>${sorted.length} screens</b> · FAIL ${counts.FAIL || 0} · WARN ${counts.WARN || 0} · PASS ${counts.PASS || 0}
<select id="p"><option value="">All personas</option>${personasSeen.map((p) => `<option>${esc(p)}</option>`).join('')}</select>
<select id="d"><option value="">All devices</option>${devices.map((d) => `<option>${esc(d)}</option>`).join('')}</select>
<select id="r"><option value="">All results</option><option>FAIL</option><option>WARN</option><option>PASS</option></select></div>
<div class="grid">${sorted.map(card).join('')}</div>
<script>const f=()=>{const p=document.getElementById('p').value,d=document.getElementById('d').value,r=document.getElementById('r').value;for(const el of document.querySelectorAll('figure'))el.hidden=(p&&el.dataset.persona!==p)||(d&&el.dataset.device!==d)||(r&&!el.classList.contains(r))};for(const id of ['p','d','r'])document.getElementById(id).onchange=f</script></html>`
}

function writeDocs(records) {
  const root = path.resolve('docs/system')
  fs.mkdirSync(path.join(root, 'pages'), { recursive: true })
  const notesFile = path.join(root, 'page-notes.json')
  const notes = fs.existsSync(notesFile) ? JSON.parse(fs.readFileSync(notesFile, 'utf8')) : {}
  const people = personas({ perBranch: false }).filter((p) => p.role && p.role !== 'customer')
  const catalog = routeCatalog()

  // ROUTES.md: every route, who may open it.
  const ops = catalog.filter((r) => r.layout === 'operations')
  const rows = ops.map((r) => `| \`${r.path}\` | ${r.kind}${r.redirectTo ? ` → \`${r.redirectTo}\`` : ''} | ${r.gate ?? '(any staff)'} | ${people.map((p) => (mayOpen(p, r.gate) ? '✓' : '·')).join(' | ')} |`)
  const other = catalog.filter((r) => r.layout !== 'operations').map((r) => `| \`${r.path}\` | ${r.layout} | ${r.kind}${r.redirectTo ? ` → \`${r.redirectTo}\`` : ''} | ${r.component ?? ''} |`)
  fs.writeFileSync(path.join(root, 'ROUTES.md'), [
    '# Routes and who can open them', '',
    '_Generated by `npm run e2e:docs` from `src/App.jsx` and `src/auth/permissions.js`. Do not edit by hand._', '',
    `Branches: ${KNOWN_BRANCHES.map((b) => `${b.name}${b.coming_soon ? ' (coming soon)' : ''}`).join(', ')}. Branch-scoped roles (Branch Admin, Team Lead, Crew, Detailer, Investor) see only their branch; the others see all branches.`, '',
    '## Operations (staff)', '',
    `| Route | Kind | Permission key | ${people.map((p) => p.id.replace(/-bacoor$/, '')).join(' | ')} |`,
    `|---|---|---|${people.map(() => '---').join('|')}|`, ...rows, '',
    '## Customer, public and stand-alone routes', '', '| Route | Area | Kind | Screen |', '|---|---|---|---|', ...other, '',
  ].join('\n'))

  // pages/<page>.md: one per walkable screen, with what the walk found on it.
  const byRoute = new Map()
  for (const r of records) { if (!byRoute.has(r.route)) byRoute.set(r.route, []); byRoute.get(r.route).push(r) }
  const pages = walkableRoutes()
  for (const r of pages) {
    const seen = (byRoute.get(r.path) || []).filter((x) => !x.tab)
    const desktop = seen.find((x) => x.device === 'desktop-1440') || seen[0]
    const who = r.layout === 'operations' ? people.filter((p) => mayOpen(p, r.gate)).map((p) => p.label.replace(' · bacoor', '')) : [r.layout === 'customer' ? 'Customer' : 'Anyone (signed out)']
    const controls = desktop?.controls || []
    fs.writeFileSync(path.join(root, 'pages', `${slug(r.path)}.md`), [
      `# \`${r.path}\` — ${r.component ?? ''}`, '',
      `**What it is for:** ${notes[r.path] || '_TODO: add one line to docs/system/page-notes.json_'}`, '',
      `**Who can open it:** ${who.join(', ') || 'nobody (check permissions.js)'}`, '',
      `**Permission key:** ${r.gate ?? '—'} · **Area:** ${r.layout}`, '',
      `**Last walk:** ${seen.length ? seen.map((x) => `${x.label} on ${x.device}: ${x.result}${(x.fails || []).length ? ` (${x.fails.join('; ')})` : ''}`).join(' · ') : 'not walked yet'}`, '',
      `## Controls on the page (${controls.length}, from the ${desktop?.label ?? ''} walk on ${desktop?.device ?? '—'})`, '',
      controls.length ? '| Control | Name | Goes to | Disabled |\n|---|---|---|---|' : '_Not walked yet._',
      ...controls.map((c) => `| ${c.role || c.tag} | ${md(c.name) || '**(no name)**'} | ${md(c.href)} | ${c.disabled ? 'yes' : ''} |`), '',
      desktop ? `Pressed in the walk: ${md((desktop.clicked || []).join(' · ') || '—')}  \nNot pressed (destructive or disabled — covered by journeys): ${md((desktop.skipped || []).join(' · ') || '—')}` : '', '',
    ].join('\n'))
  }

  // COVERAGE.md: what is and is not covered, stated plainly.
  const expected = []
  for (const p of personas({ perBranch: false })) {
    const list = screensFor(p, pages)
    for (const r of list) expected.push({ persona: p.id, route: r.path })
  }
  const walked = new Set(records.map((r) => `${r.persona}|${r.route}`))
  const missing = expected.filter((e) => !walked.has(`${e.persona}|${e.route}`))
  const fails = records.filter((r) => r.result === 'FAIL')
  const warns = records.filter((r) => r.result === 'WARN')
  const noNote = pages.filter((r) => !notes[r.path])
  const axeOff = records.some((r) => r.axe === null)
  fs.writeFileSync(path.join(root, 'COVERAGE.md'), [
    '# Coverage', '', `_Generated by \`npm run e2e:docs\` on ${new Date().toISOString().slice(0, 10)}. Gaps are listed, never hidden._`, '',
    `- Routes declared in the app: **${catalog.length}** (${catalog.filter((r) => r.kind === 'page').length} screens, ${catalog.filter((r) => r.kind === 'redirect').length} redirects)`,
    `- Persona × screen pairs expected: **${expected.length}** · walked: **${expected.length - missing.length}** · not walked: **${missing.length}**`,
    `- Screens × devices recorded: **${records.length}** · FAIL **${fails.length}** · WARN **${warns.length}**`,
    `- Screens without a purpose note: **${noNote.length}**`,
    `- Accessibility scan: ${axeOff ? '**not running — install @axe-core/playwright**' : 'axe WCAG 2.2 AA on every screen'}`, '',
    '## Failing screens', '', fails.length ? '| Persona | Page | Device | Why |\n|---|---|---|---|' : 'None.',
    ...fails.map((r) => `| ${r.label} | \`${r.url}\` | ${r.device} | ${md((r.fails || []).join('; '))} |`), '',
    '## Warnings (unnamed controls, small tap targets, network/console noise)', '', warns.length ? '| Persona | Page | Device | Detail |\n|---|---|---|---|' : 'None.',
    ...warns.slice(0, 300).map((r) => `| ${r.label} | \`${r.url}\` | ${r.device} | ${[r.unnamed ? `${r.unnamed} unnamed` : '', r.smallTargets ? `${r.smallTargets} small targets${r.smallList?.length ? `: ${r.smallList.join(', ')}` : ''}` : '', ...(r.slow || []), ...(r.problems || []).slice(0, 2).map((p) => `${p.kind} ${p.text}`)].filter(Boolean).map(md).join('; ')} |`), '',
    '## Not walked yet', '', missing.length ? missing.map((m) => `- ${m.persona}: \`${m.route}\``).join('\n') : 'Nothing — every persona × screen pair was walked.', '',
    '## Screens needing a purpose note (docs/system/page-notes.json)', '', noNote.map((r) => `- \`${r.path}\``).join('\n') || 'None.', '',
  ].join('\n'))
  console.log(`[catalog] docs/system regenerated: ROUTES.md, ${pages.length} page files, COVERAGE.md`)
}
