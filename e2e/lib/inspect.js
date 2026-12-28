// Shared checks every page test runs: what the screen shows, whether it fits, whether its controls have
// names, what went wrong on the network or console, and (when installed) an axe WCAG 2.2 AA scan.
import fs from 'node:fs'
import { targetSizeFailures } from './targetSize.js'
import path from 'node:path'
import os from 'node:os'

/** Text that should never reach a user. */
export const RAW_ERROR = /\b(undefined|NaN|\[object Object\])\b|PGRST\d+|Traceback|TypeError|ReferenceError|violates row-level security/i

/** Buttons the crawl never presses: they delete, cancel, sign out or change money. */
export const DESTRUCTIVE = /delete|remove|void|refund|cancel|sign ?out|log ?out|archive|reset|deactivate|clear|discard|approve|reject|return|submit|pay|charge|send|post|confirm|complete/i

/** Expected noise from the mocked backend (it refuses writes with 409). */
const MOCK_NOISE = /409|Writes are disabled|ERR_ABORTED/

/**
 * Watch one page for problems a user would hit: uncaught errors, console errors, failed requests
 * (CORS, offline) and API/database answers >= 400 (RLS 401/403/42501, PGRST errors, 5xx).
 */
export function watchPage(page, { allowStatus = [] } = {}) {
  const problems = []
  page.on('pageerror', (e) => problems.push({ kind: 'uncaught', text: String(e.message).slice(0, 240) }))
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const text = m.text()
    if (MOCK_NOISE.test(text)) return
    problems.push({ kind: 'console', text: text.replace(/\s+/g, ' ').slice(0, 240) })
  })
  page.on('requestfailed', (r) => {
    const f = r.failure()?.errorText || ''
    if (MOCK_NOISE.test(f)) return
    if (/supabase\.co|\/api\//.test(r.url())) problems.push({ kind: 'request-failed', text: `${r.method()} ${short(r.url())} ${f}` })
  })
  page.on('response', (r) => {
    const s = r.status()
    if (s < 400 || allowStatus.includes(s)) return
    if (!/supabase\.co|\/api\//.test(r.url())) return
    if (s === 409) return // the mocked backend refuses every write with 409
    problems.push({ kind: s >= 500 ? 'server-5xx' : s === 401 || s === 403 ? 'auth-rls' : 'http-4xx', text: `${s} ${r.request().method()} ${short(r.url())}` })
  })
  return problems
}

const short = (u) => { try { const x = new URL(u); return `${x.host.split('.')[0]}${x.pathname}` } catch { return u.slice(0, 120) } }

/** Measure the screen as a user sees it. */
/** Let finite entrance animations finish (max 2 s): a box mid-scale measures smaller than it is. */
export const settleAnimations = (page) => page.evaluate(() => Promise.race([
  Promise.all(document.getAnimations().filter((x) => Number.isFinite(x.effect?.getComputedTiming?.().endTime)).map((x) => x.finished.catch(() => {}))),
  new Promise((r) => setTimeout(r, 2000)),
])).catch(() => {})

/**
 * Wait until nothing on the page is still loading, then let the last fade finish (D-087).
 * "Loading" means: aria-busy, a spinner, a pulsing line that says Loading/Refreshing/Saving, or a pulsing placeholder
 * block. A small pulsing dot (a "live" light) is not loading. Returns false when maxMs ran out, so a record can say so.
 */
export async function settleLoading(page, { maxMs = 6000 } = {}) {
  const busy = () => page.evaluate(() => {
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
    const say = /loading|refreshing|saving|checking|please wait/i
    return [...document.querySelectorAll('[aria-busy="true"], .animate-spin, .animate-pulse')].some((el) => {
      if (!shown(el)) return false
      if (!el.classList.contains('animate-pulse')) return true
      const text = (el.textContent || '').trim()
      if (text) return say.test(text)
      const r = el.getBoundingClientRect()
      return r.height >= 12 && r.width >= 40
    })
  }).catch(() => false)
  const until = Date.now() + maxMs
  while (await busy()) {
    if (Date.now() > until) return false
    await page.waitForTimeout(150)
  }
  await page.waitForTimeout(250)
  await settleAnimations(page)
  return true
}

export async function measure(page, { phone }) {
  if (phone) await settleAnimations(page)
  const m = await page.evaluate((isPhone) => {
    const de = document.documentElement
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
    const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.value || el.getAttribute('alt')
      || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) || el.closest('label')?.textContent
      || (el.getAttribute('aria-labelledby') && document.getElementById(el.getAttribute('aria-labelledby'))?.textContent) || el.getAttribute('placeholder') || '').trim()
    const controls = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=combobox]')]
      .filter(vis).filter((el) => !el.closest('[aria-hidden="true"]') && el.getAttribute('tabindex') !== '-1')
    // Boxes for the WCAG 2.5.8 check (e2e/lib/targetSize.js). inline = a link inside a sentence (exempt).
    // Words outside any link in the same block (a dot-separated row of links has none, so it is not a sentence).
    const proseAround = (el) => [...(el?.childNodes || [])].map((n) => (n.nodeType === 3 ? n.textContent : n.nodeType === 1 && !n.matches('a, button') && !n.querySelector('a, button') ? n.textContent : '')).join(' ')
    const inSentence = (e) => e.tagName === 'A' && getComputedStyle(e).display === 'inline'
      && proseAround(e.parentElement).replace(/[\s·•|,/–—-]+/g, ' ').trim().length > 12
    const boxes = isPhone ? controls.filter((e) => !['checkbox', 'radio'].includes(e.type)).map((e) => {
      const r = e.getBoundingClientRect()
      return { x: r.x, y: r.y + window.scrollY, w: r.width, h: r.height, inline: inSentence(e),
        label: name(e).replace(/\s+/g, ' ').slice(0, 40) || `<${e.tagName.toLowerCase()} .${String(e.className?.baseVal ?? e.className).trim().split(/\s+/)[0]}>` }
    }) : []
    const list = controls.slice(0, 200).map((el) => ({
      tag: el.tagName.toLowerCase(), role: el.getAttribute('role') || '', name: name(el).replace(/\s+/g, ' ').slice(0, 60),
      href: el.getAttribute('href') || '', disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',
      // For a control with no name: enough to find it in the code (its slot, classes, icon and where it sits).
      ...(name(el) ? {} : { hint: [el.getAttribute('data-slot'), String(el.className?.baseVal ?? el.className).trim().split(/\s+/).slice(0, 4).join('.'),
        el.querySelector('svg')?.getAttribute('class')?.split(/\s+/).find((c) => c.startsWith('lucide-') && c !== 'lucide-icon'),
        el.closest('[data-slot], section, [role=dialog], header, nav')?.getAttribute('data-slot') || el.closest('section, header, nav')?.tagName.toLowerCase()].filter(Boolean).join(' | ').slice(0, 160) }),
    }))
    return {
      title: document.title,
      h1: [...document.querySelectorAll('h1')].filter(vis).map((h) => h.textContent.trim().slice(0, 80)),
      overflowPx: Math.max(0, de.scrollWidth - de.clientWidth),
      controls: list,
      unnamed: list.filter((c) => !c.name).length,
      boxes,
      textLength: document.body.innerText.trim().length,
      text: document.body.innerText.slice(0, 20000),
    }
  }, phone)
  const small = targetSizeFailures(m.boxes)
  delete m.boxes
  // Which ones, so the report can be acted on: "name (W×H)".
  return { ...m, smallTargets: small.length, smallList: small.slice(0, 12).map((f) => f.text) }
}

let axeSource = null
let axeMissing = false
/** WCAG 2.2 AA scan. Returns null (and says so in the record) when @axe-core/playwright is not installed. */
export async function axeScan(page) {
  if (axeMissing) return null
  if (!axeSource) {
    try {
      const mod = await import('@axe-core/playwright')
      axeSource = mod.default ?? mod.AxeBuilder
    } catch { axeMissing = true; return null }
  }
  // Let entrance fades finish first: axe measured a card mid-fade (opacity 0.6) as a contrast failure (25 Dec).
  // Endless animations (spinners) never finish, so only finite ones are awaited, for at most 2 s.
  await settleLoading(page)
  const result = await new axeSource({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  // where: the first few elements, so a report says which control to fix, not only which rule broke.
  // The element's own words too ("Today", "Export"): a class list alone was not enough to find a control (D-079).
  const textOf = (n) => (typeof n.target?.[0] === 'string' ? page.locator(n.target[0]).first().innerText({ timeout: 500 }).catch(() => '') : Promise.resolve(''))
  return Promise.all(result.violations.map(async (v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, where: await Promise.all(v.nodes.slice(0, 4).map(async (n) => {
    const c = n.any?.[0]?.data
    const why = c?.contrastRatio ? ` [${c.fgColor} on ${c.bgColor} = ${c.contrastRatio}:1, ${c.fontSize}]` : ''
    const words = String(await textOf(n)).replace(/\s+/g, ' ').trim().slice(0, 50)
    return `${n.target.join(' ')} :: ${String(n.html).slice(0, 140)}${words ? ` "${words}"` : ''}${why}`
  })) })))
}

/** Where screenshots go: outside git (they can show customer phone numbers). */
export function galleryDir() {
  const root = process.env.E2E_GALLERY || path.join(os.homedir(), 'hakum-test-gallery')
  const day = process.env.E2E_RUN_DATE || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
  const dir = path.join(root, `${day}-${process.env.E2E_TARGET || 'mock'}`)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export const slug = (p) => p.replace(/^\//, '').replace(/[^\w]+/g, '-').replace(/-$/, '') || 'root'

/**
 * Database tables and views (from supabase/migrations) that have an underscore in their name.
 * A user should never read one: it means developer wording leaked onto the screen.
 */
let dbNames = null
export function databaseNames() {
  if (dbNames) return dbNames
  const dir = path.resolve('supabase/migrations')
  const names = new Set()
  const re = /create\s+(?:or\s+replace\s+)?(?:materialized\s+)?(?:table|view)\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z][a-z0-9_]*_[a-z0-9_]+)"?/gi
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    if (!f.endsWith('.sql')) continue
    for (const [, n] of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(re)) names.add(n.toLowerCase())
  }
  dbNames = names
  return names
}

/** Database names visible in the page text, e.g. ['finance_daily_pl']. */
export function databaseNamesIn(text) {
  const names = databaseNames()
  return [...new Set((String(text).toLowerCase().match(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g) || []).filter((w) => names.has(w)))]
}
