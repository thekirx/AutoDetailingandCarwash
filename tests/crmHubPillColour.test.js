import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/styles/crm-hub.css'), 'utf8').replace(/\r\n/g, '\n')
const global = readFileSync(join(root, 'src/styles.css'), 'utf8').replace(/\r\n/g, '\n')

/**
 * D-136: `--planner-navy` is defined only inside `.planner-v2`. The CRM page is not inside it,
 * so the selected filter pill had no background and white text sat on white.
 */
describe('D-136: the CRM selected pill uses a colour that exists on its page', () => {
  it('does not borrow the planner-only colours', () => {
    assert.doesNotMatch(css, /--planner-/, 'crm-hub.css uses a planner-only token that is empty outside the planner board')
  })

  it('the selected pill and pick row use the app primary, which is defined at the root', () => {
    const pill = css.match(/\.crm-filter-pill\.is-selected\s*\{[^}]*\}/)?.[0] || ''
    assert.match(pill, /background:\s*var\(--primary\)/)
    assert.match(pill, /color:\s*var\(--primary-foreground\)/)
    assert.match(global, /:root\s*\{[^}]*--primary:/s, '--primary is not defined at the root')
  })
})
