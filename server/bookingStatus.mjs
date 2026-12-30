import { createClient } from '@supabase/supabase-js'
import { adminClient as admin } from './supabaseAdmin.mjs'
import { BOOKING_PROJECTIONS, findBookingById, updateBookingRecord } from './bookingRepo.mjs'
import { sendBirthdayQueueStart } from './birthdayGreetings.mjs'
import { notifyBookingPhotosReady, notifyBookingStatus } from './notifyBooking.mjs'
import { canStaffUpdateBookingStatus } from './bookingStatusAccess.mjs'
import { transitionAllowedForRole } from './bookingStatusTransitions.mjs'
import { isPaymentHandoffStatus } from './queuePaymentHandoff.mjs'
import {
  assertDetailingCompletionOutcome,
  buildExperiencePlanCardPayload,
  EXPERIENCE_LIST_TITLE,
  shouldCreateExperiencePlanCard,
} from '../src/lib/detailingCompletion.js'
import { nextPlanCardPosition, nextPlanListPosition } from '../src/lib/plannerBoard.js'
import { bearer, json, readJsonBody, setCors } from './httpUtil.mjs'

function userClient(token) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const anon = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !anon) throw new Error('Missing SUPABASE_URL or anon key')
  return createClient(url, anon, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
}

const ALLOWED = new Set(['admin', 'BossMich', 'marketing', 'sales', 'team_lead', 'detailer', 'assistant_super_admin', 'operations_lead'])

async function ensureExperienceListId(db) {
  // Reuse existing Experience list on any board (migration + prior completes).
  const { data: existingAny } = await db
    .from('plan_lists')
    .select('id')
    .eq('title', EXPERIENCE_LIST_TITLE)
    .limit(1)
    .maybeSingle()
  if (existingAny?.id) return existingAny.id

  const { data: boards } = await db
    .from('plan_boards')
    .select('id, name, created_at')
    .order('created_at', { ascending: true })
  let board =
    (boards || []).find((b) => /hakum\s*planner/i.test(b.name) || /^planner$/i.test(String(b.name || '').trim())) ||
    boards?.[0] ||
    null
  if (!board?.id) {
    const { data: created, error } = await db.from('plan_boards').insert({ name: 'Hakum Planner' }).select('id').single()
    if (error) throw error
    board = created
  }
  const { data: lists } = await db.from('plan_lists').select('id, title, position').eq('board_id', board.id)
  const existing = (lists || []).find((l) => l.title === EXPERIENCE_LIST_TITLE)
  if (existing) return existing.id
  const { data: row, error: listErr } = await db
    .from('plan_lists')
    .insert({
      board_id: board.id,
      title: EXPERIENCE_LIST_TITLE,
      position: nextPlanListPosition(lists || []),
    })
    .select('id')
    .single()
  if (listErr) throw listErr
  return row.id
}

async function insertExperienceInvestigation(db, booking, outcome, createdBy) {
  const listId = await ensureExperienceListId(db)
  const { data: cards } = await db.from('plan_cards').select('position').eq('list_id', listId)
  const position = nextPlanCardPosition([{ id: listId, plan_cards: cards || [] }], listId)
  const payload = buildExperiencePlanCardPayload({
    booking,
    outcome,
    listId,
    position,
    createdBy,
  })
  const { data: card, error } = await db.from('plan_cards').insert(payload).select('id').single()
  if (error) throw error

  const { data: assignees } = await db
    .from('staff_profiles')
    .select('id')
    .in('role', ['operations_lead', 'BossMich', 'assistant_super_admin'])
    .eq('is_active', true)
    .limit(12)

  const ids = [...new Set((assignees || []).map((r) => r.id).filter(Boolean))]
  if (ids.length) {
    await db.from('plan_card_assignees').insert(
      ids.map((staff_id) => ({
        card_id: card.id,
        staff_id,
        assigned_by: createdBy || null,
        status: 'todo',
      })),
    )
  }
  return card
}

/**
 * Ops updates booking status + triggers BusyBee SMS / push.
 * Body: { booking_id, status, completion_outcome?, notify_photos?, branch?, cancellation_reason? }
 * for_payment always goes through send_queue_ticket_to_payment (creates pos_handoffs).
 */
export async function handleBookingStatusRequest(req, res) {
  setCors(res, 'POST, OPTIONS')
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' })

  try {
    const token = bearer(req)
    if (!token) return json(res, 401, { error: 'Unauthorized' })

    const db = admin()
    const { data: userData, error: userErr } = await db.auth.getUser(token)
    if (userErr || !userData?.user) return json(res, 401, { error: 'Unauthorized' })

    const { data: staff } = await db
      .from('staff_profiles')
      .select('id, role, is_active, branch_slug, permission_grants')
      .eq('id', userData.user.id)
      .eq('is_active', true)
      .maybeSingle()
    if (!staff || !ALLOWED.has(staff.role)) return json(res, 403, { error: 'Forbidden' })

    let branch_slugs = staff.branch_slug ? [staff.branch_slug] : []
    if (staff.role === 'admin') {
      const { data: assigns } = await db
        .from('staff_branch_assignments')
        .select('branch_slug')
        .eq('staff_id', staff.id)
      if (assigns?.length) branch_slugs = assigns.map((a) => a.branch_slug).filter(Boolean)
    }

    const body = await readJsonBody(req)
    const bookingId = body.booking_id
    const status = String(body.status || '').trim()
    if (!bookingId || !status) return json(res, 400, { error: 'booking_id and status required' })

    const { data: existing, error: loadErr } = await findBookingById(db, bookingId, BOOKING_PROJECTIONS.statusDetail)
    if (loadErr) return json(res, 400, { error: loadErr.message })
    if (!existing) return json(res, 404, { error: 'Booking not found' })

    if (
      !canStaffUpdateBookingStatus(
        { ...staff, branch_slugs, permission_grants: staff.permission_grants },
        existing,
        { nextStatus: status },
      )
    ) {
      return json(res, 403, { error: 'Not allowed to update this booking' })
    }

    // State machine: the service role bypasses bookings RLS, so the ladder has
    // to be enforced here or a caller could skip Final checking or payment.
    // It also refuses for_payment before Final checking and any move to completed.
    // 400 = invalid transition, distinct from the 403 above (bad scope).
    if (!transitionAllowedForRole(existing.status, status, staff.role)) {
      return json(res, 400, {
        error: `Cannot move a booking from ${existing.status} to ${status}. Refresh and try the next step.`,
      })
    }

    if (
      existing.status === 'pending' &&
      status === 'confirmed' &&
      !['sales', 'BossMich', 'assistant_super_admin', 'operations_lead'].includes(staff.role)
    ) {
      return json(res, 403, { error: 'Only Sales, Operations Lead, or Super Admin can assign a branch.' })
    }

    const outcomeGate = assertDetailingCompletionOutcome(existing, body.completion_outcome, {
      nextStatus: status,
    })
    if (!outcomeGate.ok) return json(res, 400, { error: outcomeGate.error })

    // for_payment must create a POS handoff — never bare-update status
    if (isPaymentHandoffStatus(status)) {
      const asUser = userClient(token)
      const { data: handoff, error: handoffErr } = await asUser.rpc('send_queue_ticket_to_payment', {
        input_booking_id: bookingId,
      })
      if (handoffErr) return json(res, 400, { error: handoffErr.message })

      if (outcomeGate.outcome && existing.completion_outcome !== outcomeGate.outcome) {
        await updateBookingRecord(db, bookingId, { completion_outcome: outcomeGate.outcome }, 'id')
      }

      const { data: booking, error: reloadErr } = await findBookingById(db, bookingId, '*')
      if (reloadErr || !booking) return json(res, 400, { error: reloadErr?.message || 'Booking not found' })

      let experienceCard = null
      if (shouldCreateExperiencePlanCard(outcomeGate.outcome) && existing.completion_outcome !== outcomeGate.outcome) {
        try {
          experienceCard = await insertExperienceInvestigation(db, booking, outcomeGate.outcome, staff.id)
        } catch (err) {
          experienceCard = { error: String(err.message || err) }
        }
      }

      let notify = null
      try {
        notify = await notifyBookingStatus(booking, 'for_payment', { deferSms: true })
      } catch (err) {
        notify = { error: String(err.message || err) }
      }

      let photosNotify = null
      if (body.notify_photos) {
        try {
          photosNotify = await notifyBookingPhotosReady(booking)
        } catch (err) {
          photosNotify = { error: String(err.message || err) }
        }
      }

      return json(res, 200, {
        ok: true,
        booking: {
          id: booking.id,
          status: booking.status,
          completion_outcome: booking.completion_outcome || outcomeGate.outcome || null,
        },
        handoff,
        experienceCard,
        notify,
        photosNotify,
      })
    }

    if (status === 'cancelled') {
      const reason = String(body.cancellation_reason || body.reason || '').trim()
      if (reason.length < 3) {
        return json(res, 400, { error: 'Cancel reason must be at least 3 characters.' })
      }
    }

    const now = new Date().toISOString()
    const patch = {
      status,
      updated_at: now,
      ...(status === 'cancelled'
        ? {
            cancelled_at: now,
            cancellation_reason: String(body.cancellation_reason || body.reason || '').trim(),
          }
        : {}),
      ...(status === 'waiting' ? { waiting_at: now } : {}),
      ...(status === 'final_checking'
        ? {
            final_checking_at: now,
            ...(outcomeGate.outcome ? { completion_outcome: outcomeGate.outcome } : {}),
          }
        : {}),
      ...(status === 'completed'
        ? {
            completed_at: now,
            ...(outcomeGate.outcome ? { completion_outcome: outcomeGate.outcome } : {}),
          }
        : {}),
    }

    // Sales / SA / ASA / Operations Lead may re-assign branch when moving to Assigned to Branch (confirmed).
    const nextBranch = body.branch != null ? String(body.branch).trim() : ''
    if (nextBranch && nextBranch !== existing.branch) {
      const canAssignBranch =
        staff.role === 'sales' ||
        staff.role === 'BossMich' ||
        staff.role === 'assistant_super_admin' ||
        staff.role === 'operations_lead'
      if (!canAssignBranch) {
        return json(res, 403, { error: 'Only Sales, Operations Lead, or Super Admin can assign a branch.' })
      }
      const { data: branchRow } = await db
        .from('branches')
        .select('slug, is_active, coming_soon, is_archived')
        .eq('slug', nextBranch)
        .maybeSingle()
      if (!branchRow || branchRow.is_archived || branchRow.is_active === false) {
        return json(res, 400, { error: 'Branch is not available.' })
      }
      if (branchRow.coming_soon) {
        return json(res, 400, { error: 'This branch is coming soon.' })
      }
      patch.branch = nextBranch
    }

    const { data: booking, error } = await updateBookingRecord(db, bookingId, patch, BOOKING_PROJECTIONS.notifyFull)
    if (error) return json(res, 400, { error: error.message })

    let experienceCard = null
    if (
      ['final_checking', 'completed'].includes(status) &&
      shouldCreateExperiencePlanCard(outcomeGate.outcome) &&
      existing.completion_outcome !== outcomeGate.outcome
    ) {
      try {
        experienceCard = await insertExperienceInvestigation(db, booking, outcomeGate.outcome, staff.id)
      } catch (err) {
        experienceCard = { error: String(err.message || err) }
      }
    }

    let notify = null
    try {
      notify = await notifyBookingStatus(booking, status, { deferSms: true })
    } catch (err) {
      notify = { error: String(err.message || err) }
    }

    let birthdayStart = null
    if (status === 'in_progress' && existing.status !== 'in_progress') {
      try {
        birthdayStart = await sendBirthdayQueueStart(db, booking)
      } catch (err) {
        birthdayStart = { error: String(err.message || err) }
      }
    }

    let photosNotify = null
    if (body.notify_photos) {
      try {
        photosNotify = await notifyBookingPhotosReady(booking)
      } catch (err) {
        photosNotify = { error: String(err.message || err) }
      }
    }

    return json(res, 200, {
      ok: true,
      booking: {
        id: booking.id,
        status: booking.status,
        branch: booking.branch,
        completion_outcome: booking.completion_outcome || null,
      },
      experienceCard,
      notify,
      birthdayStart,
      photosNotify,
    })
  } catch (err) {
    return json(res, 500, { error: String(err.message || err) })
  }
}
