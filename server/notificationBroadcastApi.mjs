import { deliverUserNotifications } from './webPush.mjs'
import { bearer, json, readJsonBody, setCors } from './httpUtil.mjs'
import {
  broadcastUnfillableTokens,
  personalizeBroadcastText,
  validateNotificationCopy,
} from '../src/lib/notificationCopy.js'
import { safeNotificationPath } from './notificationTargetUrl.mjs'
import { applyCustomerAllow, broadcastReach, resolveBroadcastAudience, resolveBroadcastDispatch } from './broadcastAudience.mjs'
import { resolveActiveStaff } from './staffAuth.mjs'
import { adminClient as admin } from './supabaseAdmin.mjs'

const ALLOWED = new Set(['BossMich', 'assistant_super_admin', 'marketing'])
const ADMIN_MANAGE_ROLES = new Set(['BossMich', 'assistant_super_admin'])

/**
 * D-133: fill {name} / {branch} for each person. People whose finished text is the same are
 * sent together, so a message with no token still goes out as one batch.
 */
async function deliverPersonalized(db, recipients, { title, body, branch }, options) {
  const groups = new Map()
  for (const person of recipients) {
    const vars = { name: person.full_name || '', branch }
    const key = JSON.stringify([personalizeBroadcastText(title, vars), personalizeBroadcastText(body, vars)])
    const ids = groups.get(key) || []
    ids.push(person.id)
    groups.set(key, ids)
  }
  const total = { inserted: 0, sent: 0, failed: 0 }
  const batches = [...groups.entries()]
  for (let i = 0; i < batches.length; i += 5) {
    const results = await Promise.all(
      batches.slice(i, i + 5).map(([key, userIds]) => {
        const [personalTitle, personalBody] = JSON.parse(key)
        return deliverUserNotifications(db, { ...options, userIds, title: personalTitle, body: personalBody })
      }),
    )
    for (const delivered of results) {
      total.inserted += delivered.inbox?.inserted || 0
      total.sent += delivered.push?.sent || 0
      total.failed += delivered.push?.failed || 0
    }
  }
  return total
}

const BROADCAST_SELECT_EXTENDED =
  'id, kind, channel, title, body, url, target_audience, audience_group, employee_scope, employee_roles, allow_multipart, branch_slug, sent_count, failed_count, sent_at, updated_at'
const BROADCAST_SELECT_LEGACY =
  'id, kind, channel, title, body, url, target_audience, branch_slug, sent_count, failed_count, sent_at'

async function loadStaff(db, token) {
  return resolveActiveStaff(db, token, { select: 'id, role, is_active, branch_slug, full_name' })
}

async function selectBroadcastHistory(db, staffRole) {
  let q = db
    .from('notification_broadcasts')
    .select(BROADCAST_SELECT_EXTENDED)
    .order('sent_at', { ascending: false })
    .limit(30)
  if (!ADMIN_MANAGE_ROLES.has(staffRole)) {
    q = q.eq('audience_group', 'customers')
  }
  let { data, error } = await q
  if (error && /column .* does not exist/i.test(error.message || '')) {
    const legacy = await db
      .from('notification_broadcasts')
      .select(BROADCAST_SELECT_LEGACY)
      .order('sent_at', { ascending: false })
      .limit(30)
    data = legacy.data
    error = legacy.error
  }
  return { data: data || [], error }
}

async function resolveEmployeeIds(db, { employeeScope, employeeRoles, branchSlug }) {
  let q = db
    .from('staff_profiles')
    .select('id, full_name, role, branch_slug, is_active')
    .eq('is_active', true)
    .eq('is_archived', false)

  if (employeeScope === 'roles' && employeeRoles.length) {
    q = q.in('role', employeeRoles)
  }

  const { data: staffRows, error } = await q.limit(1000)
  if (error) return { error: error.message, rows: [] }
  let rows = staffRows || []

  if (employeeScope === 'branch' && branchSlug && rows.length) {
    const want = String(branchSlug).toLowerCase()
    const { data: extra } = await db
      .from('staff_branch_assignments')
      .select('staff_id, branch_slug')
      .in('staff_id', rows.map((r) => r.id))
    const byStaff = new Map()
    for (const a of extra || []) {
      const list = byStaff.get(a.staff_id) || []
      list.push(String(a.branch_slug || '').toLowerCase())
      byStaff.set(a.staff_id, list)
    }
    rows = rows.filter(
      (r) =>
        String(r.branch_slug || '').toLowerCase() === want ||
        (byStaff.get(r.id) || []).includes(want),
    )
  }

  return { rows, error: null }
}

/**
 * GET    /api/notification-broadcast        — list recent broadcasts
 * POST   /api/notification-broadcast        — send custom push / announcement / SMS broadcast
 * PATCH  /api/notification-broadcast        — update saved broadcast metadata (SA / ASA)
 * DELETE /api/notification-broadcast?id=... — delete broadcast record (SA / ASA)
 */
export async function collectPagedRows(buildQuery, maxRows = 50000) {
  const rows = []
  for (let from = 0; from < maxRows; from += 1000) {
    let q = buildQuery()
    if (typeof q.order === 'function') q = q.order('id', { ascending: true })
    const { data, error } =
      typeof q.range === 'function' ? await q.range(from, from + 999) : await q.limit(1000)
    if (error) return { data: rows, error }
    const batch = data || []
    rows.push(...batch)
    if (batch.length < 1000 || typeof q.range !== 'function') break
  }
  return { data: rows, error: null }
}

export async function handleNotificationBroadcastRequest(req, res) {
  setCors(res, 'GET, POST, PATCH, DELETE, OPTIONS')
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }

  const token = bearer(req)
  if (!token) return json(res, 401, { error: 'Unauthorized' })
  const db = admin()
  const staff = await loadStaff(db, token)
  if (!staff || !ALLOWED.has(staff.role)) return json(res, 403, { error: 'Forbidden' })

  if (req.method === 'GET') {
    const { data, error } = await selectBroadcastHistory(db, staff.role)
    if (error) return json(res, 400, { error: error.message })
    return json(res, 200, {
      broadcasts: data,
      can_target_employees: ADMIN_MANAGE_ROLES.has(staff.role),
      can_manage_history: ADMIN_MANAGE_ROLES.has(staff.role),
    })
  }

  if (req.method === 'PATCH') {
    if (!ADMIN_MANAGE_ROLES.has(staff.role)) {
      return json(res, 403, { error: 'Only Super Admin or Assistant Super Admin can edit broadcasts.' })
    }
    const body = await readJsonBody(req)
    const id = String(body.id || '').trim()
    if (!id) return json(res, 400, { error: 'id is required.' })

    const { data: existing, error: findErr } = await db
      .from('notification_broadcasts')
      .select('id, channel, title, body, url, kind, audience_group, allow_multipart')
      .eq('id', id)
      .maybeSingle()
    if (findErr && /column .* does not exist/i.test(findErr.message || '')) {
      return json(res, 400, { error: 'Run the latest Supabase notifications migration to edit broadcast records.' })
    }
    if (findErr) return json(res, 400, { error: findErr.message })
    if (!existing) return json(res, 404, { error: 'Broadcast not found.' })

    const nextTitle = body.title !== undefined ? String(body.title || '').trim() : existing.title
    const nextBody = body.body !== undefined ? String(body.body || '').trim() : existing.body
    const allowMultiPart =
      typeof body.allow_multipart === 'boolean'
        ? body.allow_multipart
        : Boolean(existing.allow_multipart)

    const copyCheck = validateNotificationCopy({
      channel: existing.channel || 'push',
      title: nextTitle,
      body: nextBody,
      allowMultiPart,
      requireTitle: true,
      requireBody: true,
    })
    if (!copyCheck.ok) return json(res, 400, { error: copyCheck.error })

    const patch = {
      title: nextTitle,
      body: nextBody,
      kind: body.kind ? String(body.kind).trim() : existing.kind,
      url: body.url !== undefined ? safeNotificationPath(body.url, '/account') : existing.url,
      allow_multipart: allowMultiPart,
      updated_at: new Date().toISOString(),
    }
    const { data: updated, error: updErr } = await db
      .from('notification_broadcasts')
      .update(patch)
      .eq('id', id)
      .select(BROADCAST_SELECT_EXTENDED)
      .single()
    if (updErr) return json(res, 400, { error: updErr.message })
    return json(res, 200, { broadcast: updated })
  }

  if (req.method === 'DELETE') {
    if (!ADMIN_MANAGE_ROLES.has(staff.role)) {
      return json(res, 403, { error: 'Only Super Admin or Assistant Super Admin can delete broadcasts.' })
    }
    const url = new URL(req.url, 'http://localhost')
    const id = String(url.searchParams.get('id') || '').trim()
    if (!id) return json(res, 400, { error: 'id is required.' })
    const { data, error } = await db
      .from('notification_broadcasts')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle()
    if (error) return json(res, 400, { error: error.message })
    if (!data) return json(res, 404, { error: 'Broadcast not found.' })
    return json(res, 200, { deleted: id })
  }

  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' })

  const body = await readJsonBody(req)
  const channel = ['push', 'sms', 'both'].includes(body.channel) ? body.channel : 'push'
  const allowMultiPart = Boolean(body.allow_multipart)
  const title = String(body.title || '').trim()
  const message = String(body.body || '').trim()
  if (!title || !message) return json(res, 400, { error: 'title and body are required' })

  const copyCheck = validateNotificationCopy({
    channel,
    title,
    body: message,
    allowMultiPart,
    requireTitle: true,
    requireBody: true,
  })
  if (!copyCheck.ok) {
    return json(res, 400, { error: copyCheck.error })
  }
  const unfillable = broadcastUnfillableTokens(title, message)
  if (unfillable.length) {
    return json(res, 400, {
      error: `${unfillable.join(' ')} cannot be filled in a message to many people. Use {name}, {branch} or {appUrl}, or write it out.`,
    })
  }

  // B-014: "Send me a test". Goes to the person who pressed it and nobody else, is marked as a test, and is
  // not written to Broadcast History. Same sign-in and role check as a real send (above).
  if (body.test_send === true) {
    const testKind = String(body.kind || 'promo').trim() || 'promo'
    const testBranch = body.branch_slug ? String(body.branch_slug).replace(/[-_]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()) : ''
    const delivered = await deliverPersonalized(db, [{ id: staff.id, full_name: staff.full_name || '' }], { title: `[Test] ${title}`, body: message, branch: testBranch }, {
      kind: testKind,
      url: safeNotificationPath(body.staff_url, '/operations/dashboard'),
      tag: `test-${testKind}`,
      inbox: true,
      checkCustomerPrefs: false,
    })
    return json(res, 200, { test: true, sent: Math.max(delivered.inserted, delivered.sent), failed: delivered.failed })
  }

  const dispatch = resolveBroadcastDispatch({
    audience_group: body.audience_group,
    target_audience: body.target_audience,
    branch_slug: body.branch_slug,
    employee_scope: body.employee_scope,
    employee_roles: body.employee_roles,
    channel,
    staffRole: staff.role,
  })
  if (!dispatch.ok) {
    return json(res, dispatch.status || 400, { error: dispatch.error })
  }

  const resolved = resolveBroadcastAudience(body.target_audience, body.branch_slug)
  if (!resolved.ok) {
    // Refuse rather than widen. "One branch" with no branch used to fall past
    // the compound guard below and message every customer in the company.
    if (dispatch.audienceGroup !== 'employees') {
      return json(res, 400, { error: resolved.error })
    }
  }

  const targetAudience = dispatch.audienceGroup === 'employees' ? 'all' : resolved.audience
  const branchSlug = dispatch.branchSlug
  const branchLabel = branchSlug ? String(branchSlug).replace(/[-_]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()) : ''

  // B-014: a dry run counts who would receive it and returns before anything is delivered or logged.
  const dryRun = body.dry_run === true
  let reachCustomers = 0
  let reachOptedOut = 0
  let reachStaff = 0
  let sent = 0
  let failed = 0
  let skipped = 0
  let customerSent = 0
  let employeeSent = 0
  const broadcastKind = String(body.kind || 'promo').trim() || 'promo'

  if (dispatch.audienceGroup === 'customers' || dispatch.audienceGroup === 'both') {
    let custEmpty = false
    let custFilterIds = null
    if (targetAudience === 'branch') {
      const { data: bookingCusts, error: bkErr } = await collectPagedRows(() =>
        db.from('bookings').select('customer_id').eq('branch', branchSlug).not('customer_id', 'is', null),
      )
      if (bkErr) return json(res, 400, { error: bkErr.message })
      const ids = [...new Set((bookingCusts || []).map((b) => b.customer_id).filter(Boolean))]
      if (!ids.length) custEmpty = true
      else custFilterIds = new Set(ids)
    } else if (targetAudience === 'detailing' || targetAudience === 'wash') {
      const { data: svcRows } = await db
        .from('services')
        .select('id')
        .eq('pay_category', targetAudience)
      const svcIds = (svcRows || []).map((s) => s.id)
      if (!svcIds.length) {
        custEmpty = true
      } else {
        const { data: bookingCusts, error: bkErr } = await collectPagedRows(() =>
          db.from('bookings').select('customer_id').in('service_id', svcIds).not('customer_id', 'is', null),
        )
        if (bkErr) return json(res, 400, { error: bkErr.message })
        const ids = [...new Set((bookingCusts || []).map((b) => b.customer_id).filter(Boolean))]
        if (!ids.length) custEmpty = true
        else custFilterIds = new Set(ids)
      }
    }

    let audience = []
    if (!custEmpty) {
      const { data: customers, error: custErr } = await collectPagedRows(() =>
        db
          .from('customers')
          .select('id, phone, full_name, notify_sms, notify_push, is_disabled, is_archived')
          .eq('role', 'customer')
          .eq('is_disabled', false)
          .eq('is_archived', false),
      )
      if (custErr) return json(res, 400, { error: custErr.message })
      audience = customers || []
      if (custFilterIds) {
        audience = audience.filter((c) => custFilterIds.has(c.id))
      }
      // B-014: a smart group's ids (or phones). A list that is given and empty means nobody, never everyone.
      audience = applyCustomerAllow(audience, { phones: body.phones, customer_ids: body.customer_ids })
    }

    if (dryRun) {
      const counted = broadcastReach({ customers: audience })
      reachCustomers = counted.customers
      reachOptedOut = counted.optedOut
    } else if (audience.length && (channel === 'push' || channel === 'both')) {
      const recipients = audience.filter((c) => c.notify_push !== false)
      skipped += audience.filter((c) => c.notify_push === false).length
      if (recipients.length) {
        const delivered = await deliverPersonalized(db, recipients, { title, body: message, branch: branchLabel }, {
          kind: broadcastKind,
          url: safeNotificationPath(body.url, '/account'),
          tag: broadcastKind,
          inbox: true,
          checkCustomerPrefs: false,
        })
        sent += delivered.sent
        customerSent += delivered.sent
        failed += delivered.failed
      }
    }
  }

  // Employees & customers receive In-App Inbox + Web Push only — NEVER BusyBee SMS.
  if (dispatch.audienceGroup === 'employees' || dispatch.audienceGroup === 'both') {
    const empRes = await resolveEmployeeIds(db, dispatch)
    if (empRes.error) return json(res, 400, { error: empRes.error })
    const staffRows = empRes.rows.filter((r) => r.id)
    if (dryRun) {
      reachStaff = broadcastReach({ staff: staffRows }).employees
    } else if (staffRows.length) {
      const staffUrlRaw = body.staff_url || (String(body.url || '').startsWith('/operations') ? body.url : '/operations/dashboard')
      const delivered = await deliverPersonalized(db, staffRows, { title, body: message, branch: branchLabel }, {
        kind: broadcastKind,
        url: safeNotificationPath(staffUrlRaw, '/operations/dashboard'),
        tag: `staff-${broadcastKind}`,
        inbox: true,
        checkCustomerPrefs: false,
      })
      const staffCount = Math.max(delivered.inserted, delivered.sent)
      sent += staffCount
      employeeSent += staffCount
      failed += delivered.failed
    }
  }

  if (dryRun) {
    return json(res, 200, {
      dry_run: true,
      reach: reachCustomers + reachStaff,
      customers: reachCustomers,
      opted_out: reachOptedOut,
      employees: reachStaff,
    })
  }

  const logRow = {
    kind: broadcastKind,
    channel: dispatch.audienceGroup === 'employees' ? 'push' : channel,
    title,
    body: message,
    url: safeNotificationPath(body.url, dispatch.audienceGroup === 'employees' ? '/operations/dashboard' : '/account') || null,
    target_audience: targetAudience,
    audience_group: dispatch.audienceGroup,
    employee_scope: dispatch.employeeScope,
    employee_roles: dispatch.employeeRoles,
    allow_multipart: allowMultiPart,
    branch_slug: branchSlug,
    sent_count: sent,
    failed_count: failed,
    sent_by: staff.id,
  }
  let { data: inserted, error: logErr } = await db
    .from('notification_broadcasts')
    .insert(logRow)
    .select(BROADCAST_SELECT_EXTENDED)
    .maybeSingle()
  if (logErr && /column .* does not exist|notification_broadcasts_kind_check/i.test(logErr.message || '')) {
    const legacyLog = {
      kind: ['promo', 'reminder', 'we_missed', 'aftercare', 'package_nudge', 'loyalty_nudge', 'thank_you', 'custom'].includes(broadcastKind)
        ? broadcastKind
        : 'custom',
      channel: logRow.channel,
      title,
      body: message,
      url: logRow.url,
      target_audience: targetAudience,
      branch_slug: branchSlug,
      sent_count: sent,
      failed_count: failed,
      sent_by: staff.id,
    }
    const retry = await db
      .from('notification_broadcasts')
      .insert(legacyLog)
      .select(BROADCAST_SELECT_LEGACY)
      .maybeSingle()
    inserted = retry.data
    logErr = retry.error
  }
  if (logErr) console.error('[broadcast] log failed', logErr.message)

  return json(res, 200, {
    sent,
    failed,
    skipped,
    customer_sent: customerSent,
    employee_sent: employeeSent,
    broadcast: inserted || null,
  })
}
