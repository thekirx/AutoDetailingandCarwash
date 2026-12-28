// D-090: a loading placeholder that names itself with aria-label needs a role (status), or axe reports
// aria-prohibited-attr (serious) on a plain div. Found live 26 Dec on /operations/planning (Customer Rep).
// Staff system and signed-in customer app only; the public marketing pages are never touched (owner rule).
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'

const PUBLIC = [/src[\\/]components[\\/]public[\\/]/, /PublicLandingPage\.jsx$/, /PublicQueuePage\.jsx$/, /PublicUtilityPage\.jsx$/]

function jsxFiles(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f)
    if (statSync(p).isDirectory()) jsxFiles(p, out)
    else if (p.endsWith('.jsx') && !PUBLIC.some((re) => re.test(p))) out.push(p)
  }
  return out
}

it('every labelled loading placeholder (aria-busy="true" + aria-label) has a role', () => {
  const bad = []
  for (const file of jsxFiles('src')) {
    const src = readFileSync(file, 'utf8')
    for (const m of src.matchAll(/<(div|span|ul|ol)\b[^>]*?>/gs)) {
      const tag = m[0]
      if (/aria-busy="true"/.test(tag) && /\baria-label=/.test(tag) && !/\brole=/.test(tag)) {
        bad.push(`${file.replace(/\\/g, '/')}:${src.slice(0, m.index).split('\n').length}`)
      }
    }
  }
  assert.deepEqual(bad, [])
})
