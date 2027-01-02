import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { parse } from '@babel/parser'

// D-106, D-149: a text box must have a name a screen reader can read: an `id` its <Label htmlFor> points to, aria-label,
// aria-labelledby, title, or a wrapping <label>. A placeholder is NOT a name: it vanishes once the box has text, and
// axe does not trust it. Select triggers and native selects are checked as well. A <Label> placed next to a box without htmlFor names
// nothing. The live walk found 40 such boxes on POS settings (end-of-shift fields), which only show with real rows.
// Public marketing pages are read but never edited (owner rule).
const root = path.resolve(import.meta.dirname, '../src')
const PARKED = [
  /^pages[\\/]PublicLandingPage\.jsx$/,
  /^components[\\/]public[\\/]/,
  /^pages[\\/]PublicUtilityPage\.jsx$/, // public booking and queue page: owner rule, parked as D-149 (voucher code box)
]
const NAMES = new Set(['id', 'aria-label', 'aria-labelledby', 'title'])
const FIELDS = /^(Input|input|Textarea|textarea|select|SelectTrigger)$/
const SKIP_TYPES = new Set(['hidden', 'checkbox', 'radio', 'submit', 'button', 'file'])

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name)
    if (d.isDirectory()) return files(p)
    return /\.jsx$/.test(d.name) ? [p] : []
  })
}
const elName = (el) => el.openingElement.name.name || el.openingElement.name.property?.name || ''
const attr = (el, n) => el.openingElement.attributes.find((a) => a.type === 'JSXAttribute' && a.name.name === n)

export function unnamedFields(src) {
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true })
  const found = []
  const visit = (node, inLabel) => {
    if (!node || typeof node.type !== 'string') return
    let here = inLabel
    if (node.type === 'JSXElement') {
      const n = elName(node)
      if (/^(label|Label)$/.test(n)) here = true
      if (FIELDS.test(n) && !here) {
        const type = attr(node, 'type')?.value?.value
        const spread = node.openingElement.attributes.some((a) => a.type === 'JSXSpreadAttribute')
        const named = [...NAMES].some((k) => attr(node, k))
        if (!SKIP_TYPES.has(type) && !spread && !named) found.push(node.loc.start.line)
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue
      const v = node[k]
      if (Array.isArray(v)) v.forEach((c) => visit(c, here))
      else if (v && typeof v.type === 'string') visit(v, here)
    }
  }
  visit(ast.program, false)
  return found
}

describe('every text box has a name (D-106)', () => {
  it('the scan catches a box beside an unlinked Label, and passes a linked one', () => {
    assert.deepEqual(unnamedFields('const a = <div><Label>Sort</Label><Input value={x} /></div>'), [1])
    assert.deepEqual(unnamedFields('const a = <div><Label htmlFor="s">Sort</Label><Input id="s" value={x} /></div>'), [])
    assert.deepEqual(unnamedFields('const a = <label>Sort <input value={x} /></label>'), [])
  })
  it('a placeholder alone is not a name (D-149)', () => {
    assert.deepEqual(unnamedFields('const a = <Input placeholder="Search" />'), [1])
    assert.deepEqual(unnamedFields('const a = <Input placeholder="Search" aria-label="Search customers" />'), [])
  })
  it('selects are checked too (D-149)', () => {
    assert.deepEqual(unnamedFields('const a = <select value={x}><option /></select>'), [1])
    assert.deepEqual(unnamedFields('const a = <select aria-label="Branch" value={x}><option /></select>'), [])
    assert.deepEqual(unnamedFields('const a = <Select><SelectTrigger /></Select>'), [1])
    assert.deepEqual(unnamedFields('const a = <Select><SelectTrigger aria-label="Branch" /></Select>'), [])
  })
  it('no system screen has an unnamed text box', () => {
    const bad = []
    for (const f of files(root)) {
      const rel = path.relative(root, f)
      if (PARKED.some((r) => r.test(rel))) continue
      for (const line of unnamedFields(fs.readFileSync(f, 'utf8'))) bad.push(`${rel}:${line}`)
    }
    assert.deepEqual(bad, [])
  })
})
