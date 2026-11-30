import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('QA Audit Reassessment fixes (2026-11-29)', () => {
  it('shares exact crew-exempt pay categories (ppf & detailing only) in UI logic', async () => {
    const { CREW_EXEMPT_PAY_CATEGORIES, queueTriggerRequiresPresentCrew } = await import('../src/queue/queueLogic.js')
    assert.deepEqual([...CREW_EXEMPT_PAY_CATEGORIES], ['ppf', 'detailing'])
    assert.equal(queueTriggerRequiresPresentCrew('wash'), true)
    assert.equal(queueTriggerRequiresPresentCrew('addon'), true)
    assert.equal(queueTriggerRequiresPresentCrew('general'), true)
    assert.equal(queueTriggerRequiresPresentCrew('package'), true)
    assert.equal(queueTriggerRequiresPresentCrew('ppf'), false)
    assert.equal(queueTriggerRequiresPresentCrew('detailing'), false)
  })

  it('blocks POS checkout when visit_group_id sibling query fails or cart sum mismatches handoff', async () => {
    const { validateVisitHandoffIntegrity } = await import('../src/lib/posSale.js')
    assert.equal(
      validateVisitHandoffIntegrity({
        hasVisitGroup: true,
        siblingsError: new Error('network timeout'),
        lines: [{ unit_price_minor: 510000, quantity: 1 }],
        expectedTotalMinor: 510000,
      }).ok,
      false,
    )
    assert.equal(
      validateVisitHandoffIntegrity({
        hasVisitGroup: true,
        siblingsError: null,
        lines: [{ unit_price_minor: 255000, quantity: 1 }],
        expectedTotalMinor: 510000,
      }).ok,
      false,
    )
    assert.equal(
      validateVisitHandoffIntegrity({
        hasVisitGroup: true,
        siblingsError: null,
        lines: [
          { unit_price_minor: 255000, quantity: 1 },
          { unit_price_minor: 255000, quantity: 1 },
        ],
        expectedTotalMinor: 510000,
      }).ok,
      true,
    )

    const pos = read('src/pages/PosPage.jsx')
    assert.match(pos, /siblingsError\s*=\s*error/)
    assert.match(pos, /validateVisitHandoffIntegrity/)
    assert.match(pos, /handoffIntegrityError/)
    assert.match(pos, /handleReturnToQueue\(\s*targetStatus\s*=\s*'final_checking'\s*\)/)
  })

  it('tucks secondary modules under a collapsible More group and fixes 820px collapsed rail CSS', () => {
    const layout = read('src/layouts/OperationsLayout.jsx')
    const css = read('src/styles.css')
    assert.match(layout, /PRIMARY_COMMAND_MODULE_PATHS|CORE_SIX_PATHS/)
    assert.match(layout, /More/)
    assert.match(css, /\[data-collapsible="icon"\]\s+\.command-rail-logo/)
    assert.match(css, /\.command-rail-mark/)
    assert.match(css, /\[data-collapsible="icon"\]\s+\.command-nav-btn\s*>\s*span/)
  })

  it('hardens admin_override_queue_status, narrows bookings RLS, guards price changes, and cleans stale Bacoor waiting rows', () => {
    const sql = read('supabase/migrations/20261129213500_qa_audit_hardening.sql')
    assert.match(sql, /drop policy if exists "bookings_Operational staff update" on public\.bookings/i)
    assert.match(sql, /create policy "bookings_Modify authorized roles update"/i)
    assert.match(sql, /trg_guard_booking_price_service_modify/i)
    assert.match(sql, /visit_has_present_crew/i)
    assert.match(sql, /input_next_status not in \('waiting', 'in_progress', 'final_checking', 'redo', 'cancelled'\)/i)
    assert.match(sql, /Cannot override a completed or cancelled ticket/i)
    assert.match(sql, /is_archived\s*=\s*true/i)
  })

  it('removes hardcoded DM0Z QA key fallback and stops hard-deleting audit_logs in live mutation E2E', () => {
    const e2e = read('scripts/e2e-live-mutations.mjs')
    assert.doesNotMatch(e2e, /DM0Z_/)
    assert.doesNotMatch(e2e, /from\('audit_logs'\)\.delete\(\)/)
  })
})
