import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const posPage = readFileSync(join(root, 'src/pages/PosPage.jsx'), 'utf8')

describe('POS handoff visibility', () => {
  it('filters POS handoffs to pending entries whose booking is ready for payment', () => {
    const start = posPage.indexOf('let handoffQuery = supabase')
    const end = posPage.indexOf('const statsQuery', start)
    assert.ok(start >= 0 && end > start, 'POS pending handoff query must remain scoped and inspectable')
    const query = posPage.slice(start, end)

    assert.match(query, /\.from\('pos_handoffs'\)/)
    assert.match(query, /bookings!inner\([^\n]*status/)
    assert.match(query, /\.eq\('status', 'pending'\)/)
    assert.match(query, /\.eq\('bookings\.status', 'for_payment'\)/)
  })
})
