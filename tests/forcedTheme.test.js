// The staff screens use the fixed Daylight design. A staff member who had picked Dark got light boxes with the
// dark theme's pale text on them: headings vanished (dark-mode axe walk, 25 Dec). Staff paths are always light.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forcedThemeFor } from '../src/lib/forcedTheme.js'

test('staff screens are always light, whatever the saved theme', () => {
  for (const p of ['/operations', '/operations/', '/operations/queue', '/operations/finance?tab=pl', '/operations/login']) {
    assert.equal(forcedThemeFor(p), 'light', p)
  }
})

test('public and customer pages follow the visitor\'s choice', () => {
  for (const p of ['/', '/book', '/account', '/account/more', '/signin', '/operationsx', '/queue/bacoor/tv']) {
    assert.equal(forcedThemeFor(p), undefined, p)
  }
})
