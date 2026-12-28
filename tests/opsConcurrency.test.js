import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')

describe('Concurrent ops: coalesce + stable realtime + hot indexes', () => {
  it('POS coalesces reloads, names the channel by branch, and filters handoffs by branch', () => {
    const src = read('src/pages/PosPage.jsx')
    assert.match(src, /createCoalescedReload/)
    assert.ok(src.includes('channel(`pos-${branch}`)'))
    assert.ok(!src.includes('pos-sales:${branch}:${crypto.randomUUID'))
    assert.ok(src.includes("table: 'pos_handoffs', filter: `branch=eq.${branch}`"))
    // B-005: sales is published again (28 Dec), so today's sales list hears a sale or a void live.
    assert.ok(src.includes("table: 'sales', filter: `branch=eq.${branch}`"))
  })

  it('POS opens its live channel once per branch, not again each time its reload changes (D-112)', () => {
    const src = read('src/pages/PosPage.jsx')
    const start = src.indexOf('.channel(`pos-${branch}`)')
    const effect = src.lastIndexOf('useEffect(', start)
    const close = src.indexOf('}, [', start)
    const deps = src.slice(close, src.indexOf(']', close) + 1)
    assert.ok(effect > 0 && close > start, 'found the POS channel effect')
    assert.doesNotMatch(deps, /\bload\b/, `the channel effect must not re-run when load changes: ${deps}`)
    assert.match(deps, /branch/)
  })

  it('attendance register coalesces and uses a stable channel name', () => {
    const src = read('src/pages/crew/CrewAttendancePanels.jsx')
    assert.match(src, /createCoalescedReload/)
    assert.match(src, /from 'react'/)
    // Stable per panel kind, so the Attendance and Register tabs never share one subscribed channel.
    assert.ok(src.includes('channel(`attendance-table:${branchSlug}:${panelKind}`)'))
    assert.ok(!src.includes('attendance-table:${branchSlug}:${crypto.randomUUID'))
  })

  it('notification bell shares one realtime channel via fan-out (no per-mount UUID)', () => {
    const bell = read('src/components/NotificationBell.jsx')
    const shared = read('src/lib/userNotificationsRealtime.js')
    assert.match(bell, /createCoalescedReload/)
    assert.match(bell, /subscribeUserNotificationRealtime/)
    assert.match(shared, /user-notifications-bell:/)
    assert.match(shared, /bellListeners/)
    assert.doesNotMatch(shared, /randomUUID/)
    const catalog = read('src/components/VehicleMakeModelFields.jsx')
    assert.ok(catalog.includes("channel('vehicle-catalog')"))
    assert.ok(!catalog.includes('vehicle-catalog-picker:${crypto.randomUUID'))
  })

  it('planner hears cards, lists and assignees live (B-005); my-tasks coalesces realtime; TL queue filters bookings by branch', () => {
    const planner = read('src/pages/PlanningBoardPage.jsx')
    for (const t of ['plan_cards', 'plan_lists', 'plan_card_assignees']) assert.ok(planner.includes(`table: '${t}'`), t)
    assert.match(planner, /createCoalescedReload/)
    const ops = read('src/pages/OperationsPages.jsx')
    assert.match(ops, /scheduleMyTasks/)
    assert.ok(ops.includes('my-tasks-${staffId}'))
    assert.ok(ops.includes("table: 'plan_card_assignees', filter: `staff_id=eq.${staffId}`"), 'My tasks hears a planner card given to me')
    const tl = read('src/pages/TeamLeadQueuePage.jsx')
    assert.ok(tl.includes("table: 'bookings', filter: `branch=eq.${branch}`"))
  })

  it('concurrency migration indexes POS settle path, live for_payment, and wraps payroll RLS', () => {
    const sql = read('supabase/migrations/20260819140000_concurrency_hot_path.sql')
    assert.match(sql, /transactions_pos_handoff_idx/)
    assert.match(sql, /bookings_for_payment_floor_idx/)
    assert.match(sql, /sale_line_items_product_id_idx/)
    assert.match(sql, /staff_id = \(select auth\.uid\(\)\)/)
    assert.match(sql, /revoke execute on function public\.sync_queue_assignments/)
    assert.match(sql, /from anon/)
    assert.match(sql, /TES8080/)
    assert.match(sql, /SLSE2E/)
  })
})

describe('B-005 live listeners are back', () => {
  it('the Owner floor board hears sales and expenses, by branch when one is picked', () => {
    const src = read('src/pages/SuperAdminFloorBoard.jsx')
    assert.match(src, /table: 'sales', \.\.\.\(filter \? \{ filter \} : \{\}\)/)
    assert.match(src, /table: 'expenses', \.\.\.\(filter \? \{ filter \} : \{\}\)/)
  })
  it('the forms results board hears new form answers', () => {
    assert.ok(read('src/pages/FormResultsBoardPage.jsx').includes("table: 'ops_form_submissions'"))
  })
})
