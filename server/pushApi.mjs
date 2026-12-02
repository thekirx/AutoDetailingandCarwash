import { resolvePushTargets, sendWebPushToUsers } from './webPush.mjs'
import { bearer, json, readJsonBody, setCors } from './httpUtil.mjs'
import { safeNotificationPath } from './notificationTargetUrl.mjs'
import { resolveActiveStaff } from './staffAuth.mjs'
import { adminClient as admin } from './supabaseAdmin.mjs'

/**
 * Auth matrix (playbook §7):
 * - Anon / public: targets must NOT include userId (staff fan-out only)
 * - Authenticated staff (admin/BossMich): any targets
 * - Service: any (internal)
 */
export async function handleSendPushRequest(req, res, deps = {}) {
  setCors(res, 'POST, OPTIONS', req)
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' }, req)

  try {
    const getDb = deps.admin || admin
    const getTargets = deps.resolvePushTargets || resolvePushTargets
    const sendPush = deps.sendWebPushToUsers || sendWebPushToUsers
    const body = await readJsonBody(req)
    const title = String(body.title || '').trim()
    const message = String(body.body || '').trim()
    const token = bearer(req)
    const serviceKey = 'serviceKey' in deps ? deps.serviceKey : process.env.SUPABASE_SERVICE_ROLE_KEY
    const isService = token && serviceKey && token === serviceKey

    // Any signed-in user may ping themselves (device delivery check)
    if (body.selfTest) {
      if (!token || isService) return json(res, 401, { error: 'Sign in required for self-test' }, req)
      const db = getDb()
      const { data: userData } = await db.auth.getUser(token)
      if (!userData?.user) return json(res, 401, { error: 'Unauthorized' }, req)
      const titleText = title || 'Hakum alerts ready'
      const bodyText = message || 'Push is working on this device.'
      // Prefer app shells over bare "/" so click-through lands in account/ops, not marketing home
      const url = safeNotificationPath(body.url, '/account')
      const platform = ['web', 'android', 'ios'].includes(String(body.platform || '').toLowerCase())
        ? String(body.platform).toLowerCase()
        : 'all'
      const result = await sendPush({
        userIds: [userData.user.id],
        title: titleText,
        body: bodyText,
        url,
        tag: body.tag || 'self-test',
        kind: 'self_test',
        platform,
      })
      let inboxInserted = 0
      if (body.skipInbox !== true) {
        try {
          const { error: inboxErr } = await db.from('user_notifications').insert({
            user_id: userData.user.id,
            kind: 'self_test',
            title: titleText,
            body: bodyText,
            url,
            tag: body.tag || 'self-test',
          })
          if (!inboxErr) inboxInserted = 1
        } catch {
          /* inbox is best-effort; push already attempted */
        }
      }
      return json(res, 200, { ok: true, inboxInserted, ...result }, req)
    }

    const targets = Array.isArray(body.targets) ? body.targets : []
    if (!title || !message || !targets.length) {
      return json(res, 400, { error: 'title, body, and targets[] required' }, req)
    }

    const hasUserTarget = targets.some((t) => t.userId)

    let staffOk = false
    let staffRole = null
    if (token && !isService) {
      const db = getDb()
      const staff = await resolveActiveStaff(db, token, { select: 'role, is_active' })
      staffOk = Boolean(staff)
      staffRole = staff?.role || null
    }

    if (!isService && !staffOk) {
      return json(res, 403, { error: 'Staff or service auth required to send push' }, req)
    }

    if (hasUserTarget && !isService && !['admin', 'BossMich', 'marketing'].includes(staffRole)) {
      return json(res, 403, { error: 'userId targets require admin, BossMich, or marketing' }, req)
    }

    const userIds = await getTargets(targets)
    // Normalised once, then used for both the tap and the stored inbox row, so
    // the two can never disagree about where this notification goes.
    const url = safeNotificationPath(body.url, '/')
    const result = await sendPush({
      userIds,
      title,
      body: message,
      url,
      tag: body.tag,
      kind: body.kind || 'system',
    })

    const explicitIds = targets.map((t) => t.userId).filter(Boolean)
    const inboxIds = body.inbox === false ? [] : [...new Set([...explicitIds, ...userIds])]
    let inboxInserted = 0
    if (inboxIds.length) {
      const db = getDb()
      const { error: inboxErr } = await db.from('user_notifications').insert(
        inboxIds.map((user_id) => ({
          user_id,
          kind: body.kind || 'system',
          title,
          body: message,
          url,
          tag: body.tag || null,
        })),
      )
      if (inboxErr) console.warn('[pushApi] user_notifications insert failed:', inboxErr.message)
      else inboxInserted = inboxIds.length
    }

    return json(res, 200, { ok: true, ...result, userIds: userIds.length, inboxInserted }, req)
  } catch (err) {
    return json(res, 500, { error: String(err.message || err) }, req)
  }
}

export async function handlePushSubscribeRequest(req, res) {
  setCors(res, 'POST, DELETE, OPTIONS', req)
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }

  try {
    const token = bearer(req)
    if (!token) return json(res, 401, { error: 'Sign in required' }, req)
    const db = admin()
    const { data: userData, error: userErr } = await db.auth.getUser(token)
    if (userErr || !userData?.user) return json(res, 401, { error: 'Unauthorized' }, req)
    const userId = userData.user.id

    if (req.method === 'DELETE') {
      const body = await readJsonBody(req)
      const endpoint = body.endpoint
      if (!endpoint) return json(res, 400, { error: 'endpoint required' }, req)
      await db.from('push_subscriptions').delete().eq('endpoint', endpoint).eq('user_id', userId)
      return json(res, 200, { ok: true }, req)
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' }, req)
    const body = await readJsonBody(req)
    const endpoint = body.endpoint
    const p256dh = body.keys?.p256dh || body.p256dh
    const auth = body.keys?.auth || body.auth
    if (!endpoint || !p256dh || !auth) return json(res, 400, { error: 'endpoint and keys required' }, req)

    let role = null
    let branch_slug = null
    const staff = await resolveActiveStaff(db, null, { userId, select: 'role, branch_slug, is_active' })
    if (staff) {
      role = staff.role
      branch_slug = staff.branch_slug
    } else {
      const { data: cust } = await db.from('customers').select('role').eq('id', userId).maybeSingle()
      if (cust) role = cust.role
    }

    const row = {
      endpoint,
      user_id: userId,
      p256dh,
      auth,
      role,
      branch_slug,
      user_agent: String(body.user_agent || req.headers['user-agent'] || '').slice(0, 300),
      updated_at: new Date().toISOString(),
    }

    const { error } = await db.from('push_subscriptions').upsert(row, { onConflict: 'endpoint' })
    if (error) return json(res, 400, { error: error.message }, req)
    return json(res, 200, { ok: true }, req)
  } catch (err) {
    return json(res, 500, { error: String(err.message || err) }, req)
  }
}
