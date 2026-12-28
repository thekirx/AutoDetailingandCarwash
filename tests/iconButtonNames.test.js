import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { parse } from '@babel/parser'

// D-103: a button that shows only an icon must say what it does (aria-label, aria-labelledby, title,
// or visible text). Screen readers read an unnamed button as "button", and the live page walk counts it.
// Public marketing pages are read but never edited (owner rule); findings there are parked, not failed.
const root = path.resolve(import.meta.dirname, '../src')
const PARKED = [/^pages[\\/]PublicLandingPage\.jsx$/, /^components[\\/]public[\\/]/]
const NAME_ATTRS = new Set(['aria-label', 'aria-labelledby', 'title'])

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name)
    if (d.isDirectory()) return files(p)
    return /\.jsx$/.test(d.name) ? [p] : []
  })
}

const elName = (el) => el.openingElement.name.name || el.openingElement.name.property?.name || ''
const attrs = (el) => el.openingElement.attributes.filter((a) => a.type === 'JSXAttribute').map((a) => a.name.name)
// true = surely has a visible or accessible name; false = surely none; null = cannot tell (an expression)
function named(children) {
  let unknown = false
  for (const c of children) {
    if (c.type === 'JSXText' && c.value.trim()) return true
    if (c.type === 'JSXExpressionContainer') {
      if (c.expression.type === 'JSXEmptyExpression') continue
      unknown = true
      continue
    }
    if (c.type === 'JSXElement') {
      const a = attrs(c)
      if (a.some((n) => NAME_ATTRS.has(n)) || a.includes('alt')) return true
      if (/^(span|strong|b|em|small|label)$/.test(elName(c)) || /Value$|Label$|Text$/.test(elName(c))) {
        const r = named(c.children)
        if (r) return true
        if (r === null) unknown = true
        continue
      }
      const r = named(c.children)
      if (r) return true
      if (r === null) unknown = true
    }
    if (c.type === 'JSXFragment') {
      const r = named(c.children)
      if (r) return true
      if (r === null) unknown = true
    }
  }
  return unknown ? null : false
}

function unnamedButtons(file) {
  const src = fs.readFileSync(file, 'utf8')
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true })
  const found = []
  const visit = (node) => {
    if (!node || typeof node.type !== 'string') return
    if (node.type === 'JSXElement' && /^(Button|button)$/.test(elName(node))) {
      const a = attrs(node)
      const spread = node.openingElement.attributes.some((x) => x.type === 'JSXSpreadAttribute')
      // A button with an id may be named by <label htmlFor>; the live walk checks those.
      if (!spread && !a.includes('id') && !a.some((n) => NAME_ATTRS.has(n))) {
        let kids = node.children
        if (a.includes('asChild')) {
          const child = kids.find((c) => c.type === 'JSXElement')
          if (child && attrs(child).some((n) => NAME_ATTRS.has(n))) kids = []
          else if (child) kids = child.children
        }
        if (kids.length && named(kids) === false) found.push(`${path.relative(root, file)}:${node.loc.start.line}`)
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue
      const v = node[k]
      if (Array.isArray(v)) v.forEach(visit)
      else if (v && typeof v === 'object') visit(v)
    }
  }
  visit(ast.program)
  return found
}

describe('icon-only buttons have a name (D-103)', () => {
  const all = files(root).flatMap(unnamedButtons)
  const parked = all.filter((f) => PARKED.some((re) => re.test(f)))
  const system = all.filter((f) => !parked.includes(f))

  it('no staff or customer screen has an icon-only button without a name', () => {
    assert.deepEqual(system, [])
  })

  it('the check finds the bin-only Delete button it was written for', () => {
    const tmp = path.join(root, '__probe_unnamed.jsx')
    fs.writeFileSync(tmp, 'export const X = () => <Button size="sm" onClick={() => go(1)}>\n  <Trash2 size={13} aria-hidden />\n</Button>\n')
    try {
      assert.equal(unnamedButtons(tmp).length, 1)
    } finally {
      fs.rmSync(tmp)
    }
  })

  it('lists any public-page findings (parked by the owner rule, not failed)', () => {
    if (parked.length) console.log(`parked public findings: ${parked.join(', ')}`)
    assert.ok(Array.isArray(parked))
  })
})
