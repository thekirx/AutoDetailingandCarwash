// Writes docs/architecture/pages-by-role.tree.json: every page in src/App.jsx, grouped by area, with the roles that may
// open it, read from the same rules the app uses (e2e/lib/routeCatalog.js + allowRoute through e2e/lib/personas.js).
// Regenerate after a route or role change, then finalize with Archify:
//   node scripts/archify/pagesByRole.mjs
//   node <archify>/bin/archify.mjs finalize tree docs/architecture/pages-by-role.tree.json docs/architecture/pages-by-role.tree.html --repo-root . --quality showcase --json
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { routeCatalog } from '../../e2e/lib/routeCatalog.js'
import { personas, screensFor, LABELS } from '../../e2e/lib/personas.js'

const CODE = { boss: 'Own', asa: 'ASA', admin: 'BA', opslead: 'OL', tl: 'TL', sales: 'Rep', crew: 'Crew', marketing: 'Mkt', detailer: 'Det', video: 'Vid', investor: 'Inv', customer: 'Customer', guest: 'Anyone' }
const STAFF = ['boss', 'asa', 'admin', 'opslead', 'tl', 'sales', 'crew', 'marketing', 'detailer', 'video', 'investor']

const ops = [
  ['floor', 'Floor and queue', ['/operations', '/operations/queue', '/operations/queue/new', '/operations/queue/:id', '/operations/my-tasks', '/operations/dashboard']],
  ['money', 'POS and money', ['/operations/pos', '/operations/approvals', '/operations/merch-shop']],
  ['finance', 'Finance and pay', ['/operations/finance', '/operations/monthly-payroll', '/operations/payslips', '/operations/my-advances', '/operations/reports', '/operations/kpi']],
  ['people', 'People and attendance', ['/operations/employees', '/operations/people', '/operations/attendance']],
  ['customers', 'Customers and bookings', ['/operations/crm', '/operations/bookings', '/operations/history', '/operations/inquiries', '/operations/vehicle-transfer']],
  ['catalog', 'Branches, catalogue, stock', ['/operations/branches', '/operations/cars', '/operations/inventory']],
  ['rewards', 'Rewards', ['/operations/rewards', '/operations/memberships', '/operations/vouchers']],
  ['planning', 'Planning, content, alerts', ['/operations/planning', '/operations/forms/results', '/operations/forms/results/:formSlug', '/operations/content', '/operations/notifications', '/operations/broadcast']],
  ['settings', 'Settings and system', ['/operations/settings', '/operations/settings/pos', '/operations/settings/daily-sheet', '/operations/settings/tint-finder', '/operations/settings/chatbot', '/operations/system', '/operations/audit', '/operations/data-center']],
]
const publicGroups = [
  ['pub_market', 'Marketing site (not changed by the system work)', ['/', '/home', '/services', '/services/:slug', '/shop', '/tint-finder', '/branches', '/branches/:citySlug', '/branches/:citySlug/:serviceSlug', '/partnerships', '/events', '/events/:slug', '/blog', '/blog/:slug', '/contact']],
  ['pub_do', 'Book, queue, refer, forms', ['/book', '/queue', '/queue/:branch', '/queue/:branch/tv', '/refer', '/r/:code', '/complaints', '/f/:slug', '/app']],
  ['pub_sign', 'Sign in and legal', ['/signin', '/signup', '/account/set-password', '/operations/login', '/terms', '/privacy', '/cookies', '/403', '/404', '/operations/access-denied']],
]

const app = readFileSync('src/App.jsx', 'utf8').split('\n')
function lineOf(path) {
  const last = path.replace(/^\/operations\//, '').replace(/^\//, '') || '/'
  const want = [`path="${path}"`, `path="${last}"`]
  const i = app.findIndex((l) => want.some((w) => l.includes(w)))
  return i >= 0 ? i + 1 : undefined
}

const pages = new Map(routeCatalog().filter((r) => r.kind === 'page').map((r) => [r.path, r]))
const ps = personas({ perBranch: false })
const whoOpens = (r) => ps.filter((p) => screensFor(p, [{ ...r }]).length).map((p) => p.id.replace(/-bacoor$/, ''))

function roleText(ids) {
  if (!ids.length) return 'Opened from a link (no menu)'
  if (STAFF.every((id) => ids.includes(id))) return 'Every staff role'
  return ids.map((id) => CODE[id]).join(' · ')
}
const label = (path) => path.replace(/^\/operations/, '') || '/'

const nodes = [{ id: 'system', label: 'Hakum Auto Care: every page', sublabel: `${pages.size} pages in src/App.jsx, by who may open them` }]
const used = new Set()
let n = 0
function addPage(parent, path, prefix = '') {
  const r = pages.get(path)
  if (!r) throw new Error(`not a page in src/App.jsx: ${path}`)
  used.add(path)
  const ids = whoOpens(r)
  const line = lineOf(path)
  nodes.push({
    id: `p${++n}`,
    label: prefix + (r.layout === 'operations' ? label(path) : path),
    parent,
    sublabel: roleText(ids),
    detail: `${r.component}${r.gate ? ` · gate "${r.gate}"` : ''} · ${ids.length ? ids.map((id) => LABELS[id.split('-')[0]] || id).join(', ') : 'reached by a link or redirect'}`,
    ...(line ? { sources: [{ path: 'src/App.jsx', line, label: 'route' }] } : {}),
  })
}

nodes.push({ id: 'public', label: 'Public site', parent: 'system', sublabel: 'Signed out; anyone' })
for (const [id, title, paths] of publicGroups) {
  nodes.push({ id, label: title, parent: 'public', ...(id === 'pub_do' ? {} : { collapsed: true, sublabel: `${paths.length} pages, click to open` }) })
  for (const p of paths) addPage(id, p)
}
nodes.push({ id: 'customer', label: 'Customer app', parent: 'system', sublabel: 'Signed-in customer, own data only' })
for (const [path] of [...pages].filter(([, r]) => r.layout === 'customer')) addPage('customer', path)
nodes.push({ id: 'ops', label: 'Staff operations (/operations)', parent: 'system', sublabel: 'Menu per role and grant (allowRoute)' })
for (const [id, title, paths] of ops) {
  nodes.push({ id, label: title, parent: 'ops' })
  for (const p of paths) addPage(id, p)
}
const missing = [...pages.keys()].filter((p) => !used.has(p))
if (missing.length) throw new Error(`pages not placed in a group: ${missing.join(', ')}`)

const revision = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim()
const spec = {
  schema_version: 1,
  diagram_type: 'tree',
  meta: {
    title: 'Every page, and who may open it',
    locale: 'en',
    output: 'pages-by-role.tree.html',
    quality_profile: 'showcase',
    repository: { url: 'https://github.com/thekirx/AutoDetailingandCarwash', provider: 'github', link_mode: 'local-only', revision },
  },
  layout: { direction: 'right' },
  nodes,
  cards: [
    { dot: 'cyan', title: 'Role codes', items: ['Own Owner · ASA assistant owner · BA Branch Admin · OL Operations Lead', 'TL Team Lead · Rep Customer Rep · Mkt Marketing · Det Detailer', 'Vid Video Editor · Inv Investor (read-only) · Crew day crew'] },
    { dot: 'amber', title: 'How access is decided', items: ['The menu and the route use allowRoute (src/auth/permissions.js).', 'An assistant owner\'s pages also depend on the grants the Owner gives.', 'The database checks again on every save (K24: 87 functions swept).'] },
    { dot: 'slate', title: 'Generated', items: ['From the router and role rules by scripts/archify/pagesByRole.mjs, so it cannot drift from the code.'] },
  ],
}
writeFileSync('docs/architecture/pages-by-role.tree.json', JSON.stringify(spec, null, 2) + '\n')
console.log(`pages ${pages.size}, nodes ${nodes.length}, revision ${revision.slice(0, 8)}`)
