// WCAG 1.4.3: each status colour must read at 4.5:1 on its own -soft fill (5 of 8 failed, axe 24 Dec).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const css = fs.readFileSync('src/design-tokens.css', 'utf8').split(/\.dark\b/)[0] // light theme only
const vars = Object.fromEntries([...css.matchAll(/--(status-[a-z-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]))
const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

test('every status colour is readable on its soft background', () => {
  const pairs = Object.keys(vars).filter((k) => !k.endsWith('-soft') && vars[`${k}-soft`])
  assert.ok(pairs.length >= 8, 'found the status tokens')
  const weak = pairs.map((k) => [k, ratio(vars[k], vars[`${k}-soft`])]).filter(([, r]) => r < 4.5).map(([k, r]) => `${k} ${r.toFixed(2)}:1`)
  assert.deepEqual(weak, [])
})
