import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { canStaffUpdateBookingStatus } from '../server/bookingStatusAccess.mjs'
import { canAccessPos, canChargePosSale, canDiscountPosSale, canEditQueueOperations, canModifyBookingServicePrice, canOverrideQueueStatus, canPushFinalCheckToPayment } from '../src/auth/permissions.js'
import { buildPosSalePayload, buildVisitHandoffCartLines, validateVisitHandoffIntegrity } from '../src/lib/posSale.js'
import { canTransitionQueueStatus, getBookingPrimaryNextStatus, CREW_EXEMPT_PAY_CATEGORIES, crewRequiredForPayCategory, REDO_FROM_STATUSES } from '../src/queue/queueLogic.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(root, path), 'utf8')
const sql = read('supabase/migrations/20261130170000_queue_pos_role_rules.sql')
const as = (role, extra = {}) => ({ role, is_active: true, branch_slug: 'bacoor', ...extra })

describe('Queue and POS role rules (30 Nov 2026)', () => {
  it('lets only TL, Operations Lead, ASA and Super Admin change the Queue', () => {
    for (const role of ['team_lead', 'operations_lead', 'assistant_super_admin', 'BossMich']) {
      assert.equal(canEditQueueOperations(as(role)), true, role)
    }
    for (const role of ['admin', 'staff', 'sales', 'marketing', 'detailer', 'investor']) {
      assert.equal(canEditQueueOperations(as(role)), false, role)
    }
  })

  it('lets only the Team Lead send Final Checking to payment', () => {
    for (const role of ['BossMich', 'assistant_super_admin', 'operations_lead', 'admin']) {
      assert.equal(canPushFinalCheckToPayment(as(role)), false, role)
    }
    assert.equal(canPushFinalCheckToPayment(as('team_lead')), true)
  })

  it('lets Operations Lead modify and return tickets, but not charge or discount', () => {
    const lead = as('operations_lead')
    assert.equal(canAccessPos(lead), true)
    assert.equal(canModifyBookingServicePrice(lead), true)
    assert.equal(canOverrideQueueStatus(lead), true)
    assert.equal(canChargePosSale(lead), false)
    assert.equal(canDiscountPosSale(lead), false)
  })

  it('lets Branch Admin charge but not discount, and keeps Team Lead out of POS', () => {
    assert.equal(canChargePosSale(as('admin')), true)
    assert.equal(canDiscountPosSale(as('admin')), false)
    assert.equal(canDiscountPosSale(as('BossMich')), true)
    assert.equal(canAccessPos(as('team_lead')), false)
  })

  it('uses the same crew-exempt list in the app and the database', () => {
    const list = sql.match(/queue_crew_exempt\(p_pay_category text\)[\s\S]*?in \(([^)]+)\);/)[1]
    assert.deepEqual(list.match(/\w+/g).sort(), [...CREW_EXEMPT_PAY_CATEGORIES].sort())
    for (const category of CREW_EXEMPT_PAY_CATEGORIES) assert.equal(crewRequiredForPayCategory(category), false)
    for (const category of ['wash', 'general', 'addon', 'package', '']) assert.equal(crewRequiredForPayCategory(category), true)
  })

  it('allows every status Mark Redo can start from, and never skips payment', () => {
    const allowed = Object.fromEntries(
      [...sql.matchAll(/when '(\w+)' then array\[([^\]]+)\]/g)].map(([, from, to]) => [from, to.match(/\w+/g)]),
    )
    for (const from of REDO_FROM_STATUSES) assert.ok(allowed[from]?.includes('redo'), `${from} -> redo`)
    for (const [from, next] of Object.entries(allowed)) {
      assert.ok(!next.includes('completed') && !next.includes('for_payment'), from)
    }
    assert.equal(canTransitionQueueStatus('final_checking', 'completed'), false)
  })
})

describe('Detailing board, staff permissions and duplicate bookings', () => {
  it('never offers Mark completed on an unpaid ticket', () => {
    assert.equal(getBookingPrimaryNextStatus('for_payment', { detailingPipeline: true }), null)
  })

  it('lets only the Team Lead send a Detailing job to payment, in the app and the server', () => {
    const booking = { branch: 'bacoor', status: 'final_checking' }
    const send = (staff) => canStaffUpdateBookingStatus(staff, booking, { nextStatus: 'for_payment' })
    for (const role of ['BossMich', 'assistant_super_admin', 'operations_lead', 'detailer', 'admin', 'sales', 'marketing']) {
      assert.equal(canPushFinalCheckToPayment(as(role)), false, role)
      assert.equal(send({ role, branch_slug: 'bacoor', permission_grants: { queue_all: true, pos: true } }), false, role)
    }
    assert.equal(canPushFinalCheckToPayment(as('team_lead')), true)
    assert.equal(send({ role: 'team_lead', branch_slug: 'bacoor' }), true)
    assert.equal(send({ role: 'team_lead', branch_slug: 'batangas' }), false)
    assert.equal(send({ role: 'team_lead', branch_slug: null }), false)
    const board = read('src/pages/BookingBoardPage.jsx')
    assert.equal(board.match(/getBookingPrimaryNextStatus\(/g).length, 1, 'every button uses floorNextAction')
  })

  it('removes every all-staff policy except branch-limited history reads', () => {
    for (const name of ['queue_assignments_Operational staff all', 'customer_notes_Operational staff all',
      'queue_events_Operational staff insert', 'transactions_Operational staff select']) {
      assert.ok(sql.includes(`drop policy if exists "${name}"`), name)
      assert.ok(!sql.includes(`create policy "${name}"`), name)
    }
    assert.match(sql, /created_by = \(select auth\.uid\(\)\)/)
    assert.match(sql, /revoke insert on public\.queue_events from anon, authenticated/)
  })

  it('ties every sale to its own ticket and branch', () => {
    assert.match(sql, /IF nullif\(payload->>'booking_id', ''\)::uuid IS DISTINCT FROM v_handoff_booking/)
    assert.match(sql, /ELSIF nullif\(payload->>'booking_id', ''\) IS NOT NULL THEN/)
    assert.match(sql, /ph\.branch = payload->>'branch'/)
    assert.match(sql, /WHERE ph\.id = v_handoff\s+FOR UPDATE/)
    const payload = buildPosSalePayload({ branch: 'bacoor', paymentMethod: 'cash', cart: [], activeHandoff: { id: 'h', booking_id: 'b' } })
    assert.deepEqual([payload.pos_handoff_id, payload.booking_id], ['h', 'b'])
    assert.equal(buildPosSalePayload({ branch: 'bacoor', paymentMethod: 'cash', cart: [] }).booking_id, null)
  })

  it('needs Final Checking on every service, and refuses paid tickets', () => {
    assert.match(sql, /Finish Final Checking for every service on this visit before payment/)
    assert.match(sql, /from_status = 'completed' then\s+raise exception/)
  })

  it('applies the stage and crew rules to new rows and service changes', () => {
    assert.match(sql, /before insert on public\.bookings\s+for each row execute function public\.guard_booking_insert_stage/)
    assert.match(sql, /before update of service_id on public\.bookings\s+for each row execute function public\.guard_started_service_crew/)
  })

  it('limits Branch Admin to the fields POS Modify saves', () => {
    const fields = sql.match(/to_jsonb\(new\) - array\[([^\]]+)\]/)[1].match(/\w+/g)
    const modify = read('src/queue/queueApi.js').match(/export async function updateTicketService[\s\S]*?const patch = \{([\s\S]*?)\n {2}\}/)[1]
    const saved = [...modify.matchAll(/^\s+(\w+):/gm)].map(([, key]) => key)
    assert.deepEqual([...fields].sort(), [...saved, 'updated_at'].sort())
  })

  it('lets Operations Lead assign crew without seeing staff pay or personal details', () => {
    assert.match(sql, /or public\.current_user_role\(\) = 'operations_lead'/)
    const crewList = sql.slice(sql.indexOf('function public.queue_crew_options()'), sql.indexOf('revoke all on function public.queue_crew_options()'))
    assert.doesNotMatch(crewList, /rate|salary|birth|phone|email/)
    assert.doesNotMatch(sql, /create policy [^;]* on public\.staff_profiles/)
    assert.match(read('src/queue/queueApi.js'), /supabase\.rpc\('queue_crew_options'\)/)
  })

  it('locks before checking for a duplicate, and leaves washes alone', () => {
    const guard = sql.slice(sql.indexOf('function public.guard_duplicate_detailing_booking'), sql.indexOf('-- 10a.'))
    assert.ok(guard.indexOf('pg_advisory_xact_lock') < guard.indexOf('from public.bookings b'))
    assert.match(guard, /in \('detailing', 'ppf'\)/)
    assert.match(guard, /Asia\/Manila/)
    assert.match(guard, /before insert on public\.bookings/)
  })
})

describe('POS never hides a service that failed to load', () => {
  const services = [{ id: 's1', name: 'Wash', pay_category: 'wash' }, { id: 's2', name: 'Glass', pay_category: 'addon' }]
  const row = (id, serviceId, price) => ({ id, service_id: serviceId, final_price_minor: price })
  const handoff = { id: 'h', booking_id: 'b1', amount_minor: 50000, bookings: { ...row('b1', 's1', 30000), visit_group_id: 'vg' } }
  const check = (siblings) =>
    validateVisitHandoffIntegrity({
      hasVisitGroup: true,
      lines: buildVisitHandoffCartLines({ handoff, siblings, services }),
      expectedTotalMinor: handoff.amount_minor,
    }).ok

  it('accepts the full visit', () => assert.equal(check([row('b1', 's1', 30000), row('b2', 's2', 20000)]), true))
  it('blocks a visit with one service missing', () => assert.equal(check([row('b1', 's1', 30000)]), false))
  it('blocks a visit that loads with no services', () => assert.equal(check([]), false))

  it('never picks a branch for a sale that has no ticket', () => {
    const pos = read('src/pages/PosPage.jsx')
    assert.match(pos, /const saleBranch = activeHandoff\?\.branch \|\| \(branch === 'all' \? '' : branch\)/)
    assert.match(pos, /const effectiveStockBranch = concreteBranch/)
    assert.doesNotMatch(pos, /\|\| 'bacoor'/)
  })
})
