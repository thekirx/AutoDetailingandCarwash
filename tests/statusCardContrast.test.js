import assert from 'node:assert/strict'
import fs from 'node:fs'
import { it } from 'node:test'

// D-108: the stage cards on the Queue and Bookings floor boards fill with the brand blue when selected. With a fade on
// the fill, the white label sat on a pale blue for 0.15 s (2.93:1, found by the live walk). The fill must not fade.
it('the stage card fill switches at once (no background transition)', () => {
  const css = fs.readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  const rule = css.match(/\.qmgr-status-card \{[^}]*\}/)?.[0] || ''
  assert.match(rule, /transition:/)
  assert.doesNotMatch(rule.match(/transition:[^;]*/)[0], /background|all/)
  assert.match(css, /\.qmgr-status-card-active \{[^}]*background: var\(--color-brand-primary, #052699\)/)
})
