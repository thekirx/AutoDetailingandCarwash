/**
 * Booking notification builders + BusyBee SMS + inbox/push fan-out.
 * Best-effort: never throw to callers after durable booking writes.
 */
import { applyTemplateText, bookingNotifyVars, bookingTemplateKey, templateByKey } from '../src/lib/notificationTemplates.js'
import { preferStoredCustomerName, renderQueueStatusSms } from '../src/lib/queueStatusSms.js'
import { isWalkInCustomerName } from '../src/lib/queueCustomerName.js'
import { customerNotifyAllowed } from '../src/lib/ownerRevisionsPhase7.js'
import { isStatusSmsAllowedByConfig } from '../src/lib/notificationConfig.js'
import { smsNotificationsEnabledFromSetting } from '../src/lib/smsNotificationsToggle.js'
import { busybeeSendSms } from './busybee.mjs'
import { loadNotificationConfig } from './notificationConfigApi.mjs'
import { loadTemplateMap, templateEnabled } from './notificationTemplatesDb.mjs'
import { applyPaintMaintenanceOnComplete } from './paintMaintenanceSchedule.mjs'
import { NOTIFY_EVENTS, bookingOpsEvent, branchLabel } from '../src/lib/notifyRouting.js'
import { catalogLineKind, isBookingBoardRow } from '../src/lib/serviceKinds.js'
import { renderDetailingBookingSms } from '../src/lib/detailingBookingSms.js'
import { adminClient as admin } from './supabaseAdmin.mjs'
import { runInBackground } from './runInBackground.mjs'
import { notifyRecipients, resolveStaffRecipients, sendWebPushToUsers } from './webPush.mjs'

const STATUS_COPY = {
  pending: {
    kind: 'booking_received',
    title: 'Booking received',
    sms: (b) =>
      `Hakum: We got your ${b.service_name || 'service'} for ${b.vehicle_plate || 'your vehicle'} at ${b.branch_name || b.branch}. We will confirm soon.`,
    body: (b) => `We received your ${b.service_name || 'service'} request at ${b.branch_name || b.branch}. We will confirm shortly.`,
    opsTitle: 'New booking',
    opsBody: (b) => `${b.customer_name || 'Customer'} · ${b.vehicle_plate || '—'} · ${b.service_name || 'service'} @ ${b.branch_name || b.branch}`,
  },
  confirmed: {
    kind: 'booking_confirm',
    title: 'Booking confirmed',
    sms: (b) =>
      `Hakum: ${b.service_name || 'Service'} CONFIRMED for ${b.vehicle_plate || 'your vehicle'} at ${b.branch_name || b.branch}${b.scheduled_start ? `, ${new Date(b.scheduled_start).toLocaleString('en-PH')}` : ''}. See you!`,
    body: (b) => `Your ${b.service_name || 'service'} is confirmed at ${b.branch_name || b.branch}.`,
    opsTitle: 'Booking confirmed',
    opsBody: (b) => `${b.vehicle_plate || 'Ticket'} · ${b.service_name || 'service'} confirmed @ ${b.branch_name || b.branch}`,
  },
  in_progress: {
    kind: 'booking_status',
    title: 'Service in progress',
    sms: (b) =>
      `Hakum: Working on your ${b.service_name || 'service'} for ${b.vehicle_plate || 'your car'} now.`,
    body: (b) => `Our team is working on your ${b.service_name || 'service'} for ${b.vehicle_plate || 'your vehicle'}.`,
    opsTitle: 'In progress',
    opsBody: (b) => `${b.vehicle_plate || 'Vehicle'} · ${b.service_name || 'service'} in progress @ ${b.branch_name || b.branch}`,
  },
  waiting: {
    kind: 'booking_status',
    title: 'In the queue',
    sms: (b) =>
      `Hakum: ${b.vehicle_plate || 'Your vehicle'} checked in for ${b.service_name || 'service'} at ${b.branch_name || b.branch}. You are in queue.`,
    body: (b) => `${b.vehicle_plate || 'Your vehicle'} is checked in for ${b.service_name || 'service'} at ${b.branch_name || b.branch}.`,
    opsTitle: 'New queue ticket',
    opsBody: (b) => `${b.vehicle_plate || 'Vehicle'} · ${b.service_name || 'service'} waiting @ ${b.branch_name || b.branch}`,
  },
  final_checking: {
    kind: 'booking_status',
    title: 'Final checking',
    sms: (b) =>
      `Hakum: ${b.vehicle_plate || 'Your vehicle'} (${b.service_name || 'service'}) is on final QC. Almost ready.`,
    body: (b) => `${b.vehicle_plate || 'Your vehicle'} (${b.service_name || 'service'}) is on final QC.`,
    opsTitle: 'Final checking',
    opsBody: (b) => `${b.vehicle_plate || 'Vehicle'} final check @ ${b.branch_name || b.branch}`,
  },
  for_payment: {
    kind: 'booking_status',
    title: 'Ready for payment',
    sms: (b) =>
      `Hakum: ${b.vehicle_plate || 'Your vehicle'} (${b.service_name || 'service'}) is ready — please proceed to payment.`,
    body: (b) => `Your ${b.service_name || 'service'} visit is ready for payment at the counter.`,
    opsTitle: 'Ready for payment',
    opsBody: (b) => `${b.vehicle_plate || 'Vehicle'} → POS @ ${b.branch_name || b.branch}`,
  },
  completed: {
    kind: 'booking_status',
    title: 'Service complete',
    sms: (b) =>
      `Hakum: ${b.service_name || 'Service'} for ${b.vehicle_plate || 'your car'} is done. Thank you! Book: hakumautocare.com/book`,
    body: (b) => `Your ${b.service_name || 'service'} is complete. Thank you!`,
    opsTitle: 'Visit completed',
    opsBody: (b) => `${b.vehicle_plate || 'Vehicle'} completed @ ${b.branch_name || b.branch}`,
  },
  cancelled: {
    kind: 'booking_status',
    title: 'Booking cancelled',
    sms: (b) =>
      `Hakum: Your ${b.service_name || 'service'} at ${b.branch_name || b.branch} was cancelled. Rebook anytime.`,
    body: (b) => `Your ${b.service_name || 'service'} booking at ${b.branch_name || b.branch} was cancelled.`,
    opsTitle: 'Booking cancelled',
    opsBody: (b) => `${b.vehicle_plate || 'Ticket'} cancelled @ ${b.branch_name || b.branch}`,
  },
  photos_ready: {
    kind: 'booking_photos',
    title: 'Progress photos ready',
    sms: (b) =>
      `Hakum: Photos for ${b.vehicle_plate || 'your vehicle'} (${b.service_name || 'service'}) are ready in the Hakum app.`,
    body: (b) => `Progress photos for ${b.vehicle_plate || 'your vehicle'} (${b.service_name || 'service'}) are ready in the app.`,
    opsTitle: 'Progress photos sent',
    opsBody: (b) => `${b.vehicle_plate || 'Vehicle'} photos @ ${b.branch_name || b.branch}`,
  },
}

/** Keep service labels SMS-safe (GSM single segment). */
export function shortServiceLabel(name, fallback = 'service') {
  const raw = String(name || '').trim() || fallback
  if (raw.length <= 28) return raw
  return `${raw.slice(0, 25)}…`
}

export async function hydrateBookingForNotify(db, booking) {
  if (!booking) return booking
  const [svc, br] = await Promise.all([
    !booking.services && booking.service_id
      ? db.from('services').select('name, slug, pay_category').eq('id', booking.service_id).maybeSingle()
      : { data: null },
    !booking.branch_name && booking.branch
      ? db.from('branches').select('name').eq('slug', booking.branch).maybeSingle()
      : { data: null },
  ])
  const services = booking.services || svc?.data || undefined
  let customerName = booking.customer_name
  const joined = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers
  customerName = preferStoredCustomerName(customerName, joined?.full_name)
  if (isWalkInCustomerName(customerName) && booking.customer_id) {
    const { data: cust } = await db
      .from('customers')
      .select('full_name')
      .eq('id', booking.customer_id)
      .maybeSingle()
    customerName = preferStoredCustomerName(customerName, cust?.full_name)
  }
  let specialistName = booking.specialist_name || ''
  if (!specialistName && booking.assigned_staff_id) {
    const { data: specialist } = await db
      .from('staff_profiles')
      .select('full_name')
      .eq('id', booking.assigned_staff_id)
      .maybeSingle()
    specialistName = specialist?.full_name || ''
  }
  return {
    ...booking,
    customer_name: customerName,
    specialist_name: specialistName,
    ...(services ? { services } : {}),
    branch_name: booking.branch_name || branchLabel(br?.data?.name, booking.branch),
    service_name: shortServiceLabel(booking.service_name || services?.name),
  }
}

/** An edited Notifications SMS replaces the detailing sheet. The stock sentence does not. */
export function detailingSmsOverridden(status, template) {
  if (status !== 'pending' && status !== 'confirmed') return true
  const written = String(template?.sms_body || '').trim()
  if (!written) return false
  const stock = String(templateByKey(bookingTemplateKey(status, 'customer'))?.sms_body || '').trim()
  return written !== stock
}

/** Edited SMS in Notifications replaces the rotating lines. The stock sentence does not. */
export function smsUsesRandomPool(status, template) {
  if (!renderQueueStatusSms(status, {}, () => 0)) return false
  const written = String(template?.sms_body || '').trim()
  if (!written) return true
  const stock = String(templateByKey(bookingTemplateKey(status, 'customer'))?.sms_body || '').trim()
  return written === stock
}


/**
 * Failed QA is internal: no customer or ops notice on the fail itself, nor on the
 * redo pass back through In progress / Final checking (redo_at stays stamped).
 * For payment and completed still notify.
 */
export function isSilentRedoNotify(booking, status = booking?.status) {
  if (status === 'redo') return true
  return Boolean(booking?.redo_at) && (status === 'in_progress' || status === 'final_checking')
}

const EXCLUDED_SMS_CATEGORIES = new Set(['merch', 'product', 'shop', 'voucher', 'coffee'])

/**
 * BusyBee SMS is strictly for customer booking status updates covering Detailing,
 * Services, and Packages — never merch/product/voucher rows or non-service tickets.
 */
export function isEligibleStatusSmsBooking(booking, config = null) {
  if (!booking) return false
  const svc = booking.services || {}
  const cat = String(svc.pay_category || booking.service_pay_category || '').trim().toLowerCase()
  const slug = String(svc.slug || booking.service_slug || '').trim().toLowerCase()
  const name = String(booking.service_name || svc.name || '').trim()
  if (EXCLUDED_SMS_CATEGORIES.has(cat)) return false
  if (String(svc.item_type || '').toLowerCase() === 'product') return false
  if (cat || slug) {
    const kind = catalogLineKind({ itemType: svc.item_type, payCategory: cat, slug })
    if (kind === 'merch') return false
    const eligibleKind = kind === 'detailing' || kind === 'service' || kind === 'package' || kind === 'ppf'
    if (!eligibleKind) return false
    return config ? isStatusSmsAllowedByConfig(config, null, kind).allowed : true
  }
  const hasServiceIdentity = Boolean(booking.service_id || (name && name.toLowerCase() !== 'merch'))
  if (!hasServiceIdentity) return false
  return config ? isStatusSmsAllowedByConfig(config, null, 'service').allowed : true
}

/** Customer-facing inbox/SMS/push payload. */
export function buildBookingNotifyPayload(booking, status, templates = null, options = {}) {
  const key = status || booking?.status
  const copy = STATUS_COPY[key]
  if (!booking || !copy || isSilentRedoNotify(booking, key)) return null
  const tplKey = bookingTemplateKey(key, 'customer')
  if (templates && !templateEnabled(templates, tplKey)) return null
  const tpl = templates?.[tplKey]
  const vars = bookingNotifyVars(booking)
  const phone = booking.customer_phone
  const userId = booking.customer_id || null
  const rotated = smsUsesRandomPool(key, tpl) ? renderQueueStatusSms(key, booking, options.random) : null
  const detailingLine =
    isBookingBoardRow(booking) && !detailingSmsOverridden(key, tpl)
      ? renderDetailingBookingSms(key === 'confirmed' ? 'crew' : 'customer', booking, options.random)
      : null
  const sms = detailingLine || rotated || applyTemplateText(tpl?.sms_body, vars, copy.sms(booking))
  const body = detailingLine || applyTemplateText(tpl?.body, vars, copy.body(booking))
  return {
    phone,
    userId,
    kind: copy.kind,
    title: applyTemplateText(tpl?.title, vars, copy.title),
    body,
    sms,
    // Floor statuses → live queue; booking lifecycle / photos stay on account home
    url: userId
      ? ['waiting', 'in_progress', 'final_checking', 'for_payment'].includes(key)
        ? '/account/queue'
        : '/account'
      : '/book',
    tag: `booking-${booking.id}-${key}`,
  }
}

/**
 * Ops fan-out rule: branch admin / TL (+ detailer on detailing jobs) of the booking's branch,
 * plus SA / ASA / Ops Lead everywhere. Crew hear about their own cars via crew_assigned.
 */
export function buildOpsNotifyRule(booking, status = booking?.status) {
  const rule = NOTIFY_EVENTS[bookingOpsEvent(status)]
  const roles = isBookingBoardRow(booking) ? rule.roles : rule.roles.filter((r) => r !== 'detailer')
  return { ...rule, roles, branch: booking?.branch || null }
}

export function buildOpsNotifyCopy(booking, status, templates = null) {
  const key = status || booking?.status
  const copy = STATUS_COPY[key]
  if (!booking || !copy || isSilentRedoNotify(booking, key)) return null
  const tplKey = bookingTemplateKey(key, 'ops')
  if (templates && !templateEnabled(templates, tplKey)) return null
  const tpl = templates?.[tplKey]
  const vars = bookingNotifyVars(booking)
  const { urls } = NOTIFY_EVENTS[bookingOpsEvent(key)]
  return {
    kind: `ops_${copy.kind}`,
    title: applyTemplateText(tpl?.title, vars, copy.opsTitle || copy.title),
    body: applyTemplateText(tpl?.body, vars, copy.opsBody(booking)),
    url: urls[0],
    urls,
    tag: `ops-booking-${booking.id}-${key}`,
  }
}

async function logSmsEvent(db, { phone, message, eventType, bookingId, customerId, status, providerResponse }) {
  const row = {
    phone,
    message,
    event_type: eventType,
    booking_id: bookingId || null,
    customer_id: customerId || null,
    provider: 'busybee',
    status,
    provider_response: providerResponse || null,
    sent_at: status === 'sent' ? new Date().toISOString() : null,
  }
  const { error } = await db.from('sms_events').insert(row)
  if (error) {
    await db.from('sms_events').insert({
      to_phone: phone,
      body: message,
      template_type: eventType,
      status,
    })
  }
}

async function writeInbox(db, userIds, { kind, title, body, url, tag }) {
  const ids = [...new Set((userIds || []).filter(Boolean))]
  if (!ids.length) return { inserted: 0 }
  const rows = ids.map((user_id) => ({ user_id, kind, title, body, url, tag }))
  const { error } = await db.from('user_notifications').insert(rows)
  return error ? { error: error.message } : { inserted: rows.length }
}

export async function isSmsNotificationsEnabled(db = admin()) {
  const { data } = await db.from('app_settings').select('value').eq('key', 'sms_notifications').maybeSingle()
  return smsNotificationsEnabledFromSetting(data?.value)
}

/**
 * After booking create/status change: SMS + customer inbox/push + ops inbox/push.
 */
export async function notifyBookingStatus(booking, status = booking?.status, { deferSms = false, defer = runInBackground } = {}) {
  if (isSilentRedoNotify(booking, status)) return { skipped: true, reason: 'redo_silent' }
  const key = status || booking?.status
  const db = admin()
  const hydrated = await hydrateBookingForNotify(db, booking)
  let templates = null
  try {
    templates = await loadTemplateMap(db)
  } catch (err) {
    console.warn('[notify] template map failed', err?.message || err)
  }
  const config = await loadNotificationConfig(db)
  const payload = buildBookingNotifyPayload(hydrated, status, templates)
  if (!payload) return { skipped: true }

  const result = { sms: null, inbox: null, push: null, ops: null, smsEnabled: true }

  let customerPrefs = null
  if (payload.userId) {
    const { data: cust } = await db
      .from('customers')
      .select('id, notify_sms, notify_push, is_disabled')
      .eq('id', payload.userId)
      .maybeSingle()
    customerPrefs = cust
  }

  // A customer who muted both channels (or whose account is disabled) is simply not contacted below.
  // Staff must still hear about the ticket, so this does NOT return early (it used to, which also silenced the shop).

  const smsOn = Boolean((await isSmsNotificationsEnabled(db)) && config.sms_enabled !== false)
  result.smsEnabled = smsOn
  const statusGate = isStatusSmsAllowedByConfig(config, key, null)
  const smsEligible = isEligibleStatusSmsBooking(hydrated, config)

  // D-113: the text, the customer's app notice and the staff bells do not depend on each other. Sent one after
  // another, a status tap waited ~10 s (BusyBee alone takes ~5 s); now they go side by side and all finish
  // before this returns. A failed text never stops the staff bells.
  const smsTask = (async () => {
  if (payload.phone && smsOn && statusGate.allowed && smsEligible && customerNotifyAllowed(customerPrefs, 'sms')) {
    let userSmsOk = true
    if (payload.userId) {
      const { data: authUser, error: authErr } = await db.auth.admin.getUserById(payload.userId)
      if (!authErr && authUser?.user?.user_metadata?.sms_opt_in === false) userSmsOk = false
    }

    if (userSmsOk) {
      const sms = await busybeeSendSms({
        phone: payload.phone,
        message: payload.sms,
        senderId: config.sms_sender_id,
      })
      result.sms = sms
      await logSmsEvent(db, {
        phone: payload.phone,
        message: payload.sms,
        eventType: payload.kind,
        bookingId: hydrated.id,
        customerId: payload.userId,
        status: sms.status,
        providerResponse: sms.providerResponse,
      })
    } else {
      result.sms = { ok: false, status: 'opted_out', providerResponse: 'user_metadata.sms_opt_in=false' }
      await logSmsEvent(db, {
        phone: payload.phone,
        message: payload.sms,
        eventType: payload.kind,
        bookingId: hydrated.id,
        customerId: payload.userId,
        status: 'opted_out',
        providerResponse: 'user_metadata.sms_opt_in=false',
      })
    }
  } else if (payload.phone && smsOn && !statusGate.allowed) {
    result.sms = { ok: false, status: 'skipped', providerResponse: statusGate.reason }
  } else if (payload.phone && !smsOn) {
    // Checked before eligibility: with the master switch off every booking is "not eligible", which hid the real reason.
    result.sms = { ok: false, status: 'disabled', providerResponse: 'SMS notifications toggled off by admin' }
    await logSmsEvent(db, {
      phone: payload.phone,
      message: payload.sms,
      eventType: payload.kind,
      bookingId: hydrated.id,
      customerId: payload.userId,
      status: 'disabled',
      providerResponse: 'sms_notifications.enabled=false',
    })
  } else if (payload.phone && !smsEligible) {
    result.sms = { ok: false, status: 'skipped', providerResponse: 'status_sms_services_packages_detailing_only' }
  } else if (payload.phone && customerPrefs && !customerNotifyAllowed(customerPrefs, 'sms')) {
    result.sms = { ok: false, status: 'muted', providerResponse: 'customers.notify_sms=false or is_disabled' }
  }
  })()

  const appTask = (async () => {
  if (payload.userId && customerNotifyAllowed(customerPrefs, 'push')) {
    result.inbox = await writeInbox(db, [payload.userId], payload)
    if (config.push_notifications_enabled === false) {
      result.push = { skipped: true, reason: 'push_disabled_by_admin' }
    } else {
      try {
        result.push = await sendWebPushToUsers({
          userIds: [payload.userId],
          title: payload.title,
          body: payload.body,
          url: payload.url,
          tag: payload.tag,
          kind: payload.kind,
        })
      } catch (err) {
        result.push = { error: String(err.message || err) }
      }
    }
  } else if (payload.userId) {
    result.push = { ok: false, status: 'muted', providerResponse: 'customers.notify_push=false or is_disabled' }
  }
  })()

  const opsTask = (async () => {
  const opsCopy = buildOpsNotifyCopy(hydrated, status, templates)
  if (opsCopy) {
    try {
      const recipients = await resolveStaffRecipients(db, { ...buildOpsNotifyRule(hydrated, status), excludeId: payload.userId })
      result.ops = await notifyRecipients(db, recipients, opsCopy)
    } catch (err) {
      result.ops = { error: String(err.message || err) }
    }
  }
  })()

  // D-118: with deferSms the screen is released as soon as the app notice and the staff bells are written; the text
  // (BusyBee answers in ~5 s) finishes in the background and is logged when it does.
  if (deferSms) {
    // Said to the screen only when a text will really be attempted (a walk-in with no phone gets none).
    result.smsDeferred = Boolean(payload.phone && smsOn && statusGate.allowed && smsEligible && customerNotifyAllowed(customerPrefs, 'sms'))
    defer(smsTask, 'notify-sms')
  }
  const settled = await Promise.allSettled(deferSms ? [appTask, opsTask] : [smsTask, appTask, opsTask])
  const failed = settled.find((r) => r.status === 'rejected')
  if (failed) throw failed.reason

  // On Successful Release: Ceramic/PPF enroll or Paint Maintenance resets the 6-mo clock (deduped).
  if (status === 'completed') {
    try {
      await seedMaintenanceReminder(db, hydrated)
    } catch (err) {
      console.warn('[notify] maintenance seed failed', err?.message || err)
    }
  }

  return result
}

/** @deprecated name kept for tests — delegates to paint-maintenance program module. */
export async function seedMaintenanceReminder(db, booking) {
  return applyPaintMaintenanceOnComplete(db, booking)
}

/** Customer push + SMS when progress photos land on a visit. */
export async function notifyBookingPhotosReady(booking) {
  return notifyBookingStatus(booking, 'photos_ready')
}
