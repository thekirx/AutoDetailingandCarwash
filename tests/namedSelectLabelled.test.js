// axe select-name (24 Dec): a dropdown with no label is announced as just "combo box".
// Every NamedSelect needs an id (paired with <Label htmlFor>) or an aria-label.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execSync } from 'node:child_process'

const files = execSync('git ls-files src', { encoding: 'utf8' }).split('\n').filter((f) => f.endsWith('.jsx'))

test('every NamedSelect has a label', () => {
  const missing = []
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8')
    for (const m of src.matchAll(/<NamedSelect\b([\s\S]*?)\/>/g)) {
      const props = m[1]
      if (/\baria-label=|\baria-labelledby=/.test(props)) continue
      const expr = props.match(/\bid=\{([^}`]+\))\}/)
      if (expr && src.includes(`htmlFor={${expr[1]}}`)) continue
      const id = props.match(/\bid=(?:"([^"]+)"|\{`([^`]+)`\})/)
      if (!id) { missing.push(`${f}:${src.slice(0, m.index).split('\n').length} (no id or aria-label)`); continue }
      const key = (id[1] || id[2]).replace(/\$\{[^}]+\}/g, '')
      if (!src.includes(`htmlFor="${id[1]}"`) && !(id[2] && src.includes(`htmlFor={\`${id[2]}\`}`)) && !src.includes(`htmlFor="${key}`)) {
        missing.push(`${f}:${src.slice(0, m.index).split('\n').length} (id ${id[1] || id[2]} has no <Label htmlFor>)`)
      }
    }
  }
  assert.deepEqual(missing, [])
})

test('every Base UI SelectTrigger has a name', () => {
  const missing = []
  for (const f of files.filter((x) => !x.includes('components/ui/'))) {
    const src = fs.readFileSync(f, 'utf8')
    for (const m of src.matchAll(/<SelectTrigger\b([^>]*)>/g)) {
      if (!/aria-label|aria-labelledby|\bid=/.test(m[1])) missing.push(`${f}:${src.slice(0, m.index).split('\n').length}`)
    }
  }
  assert.deepEqual(missing, [])
})
