// The route catalog, read straight from src/App.jsx so it can never drift from the real router.
// Every matrix test, the catalog docs and the coverage report start from this list.
//
//   import { routeCatalog } from './routeCatalog.js'
//   routeCatalog() -> [{ path, kind, gate, layout, component, sample }]
//
// kind:   'page' (renders a screen) | 'redirect' (a <Navigate>) | 'catchall' (path '*' / '/x/*')
// gate:   the allowRoute() key from gate('<key>', ...) on operations routes, else null
// layout: 'public' | 'customer' | 'operations' | 'standalone'
// sample: a concrete URL for paths with :params (null when no safe sample exists)
import fs from 'node:fs'
import path from 'node:path'
import { parse } from '@babel/parser'

const APP = path.resolve(import.meta.dirname, '../../src/App.jsx')

// Concrete values for dynamic segments. Unknown ids still render the page's own "not found" state,
// which is itself worth checking; ids that need real rows are exercised by the journeys instead.
const PARAM_SAMPLES = {
  ':slug': 'sample',
  ':citySlug': 'bacoor',
  ':serviceSlug': 'car-wash',
  ':code': 'SAMPLE',
  ':branch': 'bacoor',
  ':id': '00000000-0000-0000-0000-000000000000',
  ':formSlug': 'sample',
}

const attr = (el, name) => el.openingElement.attributes.find((a) => a.type === 'JSXAttribute' && a.name.name === name)
const strAttr = (el, name) => {
  const a = attr(el, name)
  return a?.value?.type === 'StringLiteral' ? a.value.value : null
}
const nameOf = (node) => (node?.type === 'JSXElement' ? node.openingElement.name.name : null)

function describeElement(expr) {
  // element={<X/>} or element={gate('key', <X/>)}
  if (!expr) return { component: null, gate: null }
  if (expr.type === 'JSXElement') return { component: nameOf(expr), gate: null, el: expr }
  if (expr.type === 'CallExpression' && expr.callee.name === 'gate') {
    const [key, inner] = expr.arguments
    return { component: nameOf(inner), gate: key?.value ?? null, el: inner }
  }
  return { component: null, gate: null }
}

function join(parent, child) {
  if (!child) return parent
  if (child.startsWith('/')) return child
  return `${parent.replace(/\/$/, '')}/${child}`
}

let cache = null

export function routeCatalog() {
  if (cache) return cache
  const ast = parse(fs.readFileSync(APP, 'utf8'), { sourceType: 'module', plugins: ['jsx'] })
  const out = []

  const visit = (node, parentPath, layout) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'JSXElement' && nameOf(node) === 'Route') {
      const p = strAttr(node, 'path')
      const isIndex = Boolean(attr(node, 'index'))
      const elExpr = attr(node, 'element')?.value?.expression
      const { component, gate, el } = describeElement(elExpr)
      const full = isIndex ? parentPath : join(parentPath, p)

      let nextLayout = layout
      if (component === 'PublicLayout') nextLayout = 'public'
      if (component === 'OperationsLayout') nextLayout = 'operations'
      if (component === 'ProtectedRoute') {
        const roles = attr(el, 'allowedRoles')?.value
        const src = roles ? JSON.stringify(roles) : ''
        nextLayout = src.includes('"customer"') ? 'customer' : 'operations'
      }

      const wrapper = ['PublicLayout', 'ProtectedRoute', 'OperationsLayout'].includes(component) && !isIndex
      if ((p || isIndex) && !(wrapper && component !== 'OperationsLayout')) {
        const kind = full.endsWith('*') ? 'catchall' : component === 'Navigate' ? 'redirect' : 'page'
        const target = component === 'Navigate' ? strAttr(el, 'to') : null
        const sample = full.includes(':')
          ? full.replace(/:[A-Za-z]+/g, (m) => PARAM_SAMPLES[m] ?? m)
          : full
        if (component !== 'OperationsLayout') {
          out.push({ path: full, kind, gate, layout: p?.startsWith('/') && layout === 'root' ? 'standalone' : nextLayout === 'root' ? 'standalone' : nextLayout, component, redirectTo: target, sample: sample.includes(':') ? null : sample })
        }
      }
      for (const child of node.children) visit(child, full || parentPath, nextLayout)
      return
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'start' || key === 'end') continue
      const v = node[key]
      if (Array.isArray(v)) v.forEach((c) => visit(c, parentPath, layout))
      else if (v && typeof v === 'object' && v.type) visit(v, parentPath, layout)
    }
  }

  const app = ast.program.body.find((n) => n.type === 'ExportDefaultDeclaration')
  visit(app, '', 'root')
  // The same path can be declared twice (e.g. /operations index + layout); keep the first.
  const seen = new Set()
  cache = out.filter((r) => (seen.has(r.path) ? false : seen.add(r.path)))
  // An ungated redirect is only as open as the page it lands on (e.g. /operations/payroll -> monthly-payroll).
  const byPath = new Map(cache.map((r) => [r.path, r]))
  for (const r of cache) {
    if (r.kind !== 'redirect' || r.gate || !r.redirectTo?.startsWith('/operations/')) continue
    const target = byPath.get(r.redirectTo.split('?')[0])
    if (target?.gate) { r.gate = target.gate; r.gateInherited = true }
  }
  return cache
}

/** Screens worth walking: real pages with a concrete URL, landing pages excluded (out of scope). */
export const MARKETING = new Set(['/home', '/services', '/services/:slug', '/shop', '/tint-finder', '/branches', '/branches/:citySlug', '/branches/:citySlug/:serviceSlug', '/partnerships', '/contact', '/events', '/events/:slug', '/blog', '/blog/:slug', '/terms', '/privacy', '/cookies'])

export function walkableRoutes(layouts = ['public', 'customer', 'operations', 'standalone']) {
  return routeCatalog().filter((r) => r.kind === 'page' && r.sample && layouts.includes(r.layout) && !MARKETING.has(r.path))
}
