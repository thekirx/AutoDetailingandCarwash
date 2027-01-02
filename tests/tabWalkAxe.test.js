import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const tabWalk = readFileSync(join(root, 'e2e/matrix/tab-walk.spec.js'), 'utf8').replace(/\r\n/g, '\n')
const reporter = readFileSync(join(root, 'e2e/reporters/catalog-reporter.js'), 'utf8').replace(/\r\n/g, '\n')

/** D-148: 922 tab screenshots recorded `axe: null`, and COVERAGE.md then said axe was not installed. */
describe('D-148: the tab walk runs axe and the report trusts only real results', () => {
  it('no tab record is hard-coded to axe: null', () => {
    assert.doesNotMatch(tabWalk, /axe:\s*null/)
  })

  it('both tab loops scan each tab and fail on serious or critical findings', () => {
    assert.equal((tabWalk.match(/axeScan\(page\)/g) || []).length, 2, 'each of the two loops scans')
    assert.match(tabWalk, /\['critical', 'serious'\]/)
  })

  it('the report says axe is off only when a scan really could not run', () => {
    assert.match(reporter, /records\.some\(\(r\) => r\.axe === null\)/)
    assert.doesNotMatch(tabWalk, /axe:\s*null/, 'a hard-coded null would make the report lie')
  })
})
