/**
 * Shared paint-maintenance reminder send (cron + ops manual send).
 * In-app notice + Web Push first. When those reach no one, one BusyBee SMS (D-041, owner rule 28 Dec 2026:
 * maintenance is a customer reminder, which the SMS policy allows). The car counts as reminded only when one of them
 * actually went out.
 */
import { deliverUserNotifications, sendWebPushToUsers } from './webPush.mjs'
import { busybeeSendSms } from './busybee.mjs'
import { loadNotificationConfig } from './notificationConfigApi.mjs'
import { renderNotificationMessage } from '../src/lib/notificationCopy.js'
import { templateByKey } from '../src/lib/notificationTemplates.js'
import { PAINT_MAINTENANCE_SLUG } from '../src/lib/paintMaintenance.js'
import { isWalkInCustomerName } from '../src/lib/queueCustomerName.js'
import { customerNotifyAllowed } from '../src/lib/ownerRevisionsPhase7.js'
import { smsNotificationsEnabledFromSetting } from '../src/lib/smsNotificationsToggle.js'

const SMS_DEFAULT = templateByKey('reminder.paint_maintenance')?.sms_body || '{plate} is due for paint maintenance. Book at hakumautocare.com/book.'

/** "Hakum: Hi Ana, ABC1234 is due for paint maintenance. …" — one SMS part, no "Hi Walk-in". */
export function buildMaintenanceSms(row) {
  const raw = String(row?.customer_name || '').trim()
  const first = raw && !isWalkInCustomerName(raw) ? raw.split(/\s+/)[0] : ''
  const body = renderNotificationMessage(SMS_DEFAULT, { plate: row?.plate_number, name: first })
  const text = `Hakum: ${first ? body : body.replace(/^Hi there,\s*/i, '')}`
  return text.length <= 160 ? text : text.slice(0, 157).trimEnd() + '...'
}

/** Why no SMS may go, or null when one may. */
async function maintenanceSmsBlocked(db, row) {
  if (!String(row?.customer_phone || '').trim()) return 'no_phone'
  const { data: setting } = await db.from('app_settings').select('value').eq('key', 'sms_notifications').maybeSingle()
  if (!smsNotificationsEnabledFromSetting(setting?.value)) return 'sms_off'
  const config = await loadNotificationConfig(db)
  if (config.sms_enabled === false || config.maintenance_sms_enabled === false) return 'sms_off'
  if (row.customer_id) {
    const { data: customer } = await db.from('customers').select('notify_sms, is_disabled').eq('id', row.customer_id).maybeSingle()
    if (!customerNotifyAllowed(customer, 'sms')) return 'sms_opted_out'
  }
  return null
}

async function logMaintenanceSms(db, row, message, sms) {
  await db.from('sms_events').insert({
    phone: row.customer_phone,
    message,
    event_type: 'maintenance_reminder',
    booking_id: row.booking_id || null,
    customer_id: row.customer_id || null,
    vehicle_id: row.vehicle_id || null,
    provider: 'busybee',
    status: sms.status || (sms.ok ? 'sent' : 'failed'),
    provider_response: sms.providerResponse == null ? null : String(sms.providerResponse).slice(0, 500),
    sent_at: sms.ok ? new Date().toISOString() : null,
  })
}

function settingFor(settings, servicesBySlug, serviceSlug, branchSlug, programKey) {
  const lookupSlugs = []
  if (
    programKey === 'paint_maintenance' ||
    String(serviceSlug).includes('ceramic') ||
    String(serviceSlug).includes('paint-protection')
  ) {
    lookupSlugs.push(PAINT_MAINTENANCE_SLUG)
  }
  lookupSlugs.push(String(serviceSlug || '').toLowerCase())

  const rows = settings || []
  for (const slug of lookupSlugs) {
    const svc = servicesBySlug.get(slug)
    const svcId = svc?.id || null
    if (!svcId && slug !== String(serviceSlug || '').toLowerCase()) continue
    const match =
      rows.find((s) => s.scope === 'per_service_branch' && s.service_id === svcId && s.branch_slug === branchSlug) ||
      rows.find((s) => s.scope === 'per_service' && s.service_id === svcId)
    if (match) return match
  }
  return (
    rows.find((s) => s.scope === 'per_branch' && s.branch_slug === branchSlug) ||
    rows.find((s) => s.scope === 'whole') ||
    { channel: 'both', title: null, message: null }
  )
}

/**
 * Send push/SMS for one schedule row and mark notified (unless dryRun).
 * @param {object} opts
 * @param {import('@supabase/supabase-js').SupabaseClient} opts.db
 * @param {object} opts.row vehicle_maintenance_schedules row
 * @param {object[]} [opts.settings] notification_settings
 * @param {Map<string, {id:string,slug:string,name:string}>} [opts.servicesBySlug]
 * @param {boolean} [opts.force] allow re-send when status=notified
 * @param {boolean} [opts.markNotified=true]
 * @param {typeof busybeeSendSms} [opts.sendSms] BusyBee sender (tests pass a stand-in)
 */
export async function sendPaintMaintenanceReminder({
  db,
  row,
  settings = null,
  servicesBySlug = null,
  force = false,
  markNotified = true,
  sendSms = busybeeSendSms,
}) {
  if (!row?.id) return { ok: false, error: 'missing_row' }
  if (!force && row.status !== 'scheduled' && row.status !== 'notified') {
    return { ok: false, error: 'not_scheduled', status: row.status }
  }

  let settingRows = settings
  if (!settingRows) {
    const { data } = await db
      .from('notification_settings')
      .select('scope, service_id, branch_slug, channel, frequency_months, enabled, title, message')
      .eq('enabled', true)
    settingRows = data || []
  }

  let bySlug = servicesBySlug
  if (!bySlug) {
    const { data: services } = await db.from('services').select('id, slug, name')
    bySlug = new Map((services || []).map((s) => [String(s.slug || '').toLowerCase(), s]))
  }

  const setting = settingFor(settingRows, bySlug, row.service_slug, row.branch_slug, row.program_key)
  const channel = 'push'
  const svc =
    bySlug.get(PAINT_MAINTENANCE_SLUG) || bySlug.get(String(row.service_slug || '').toLowerCase())
  const title =
    String(setting.title || '').trim() || 'Hakum Auto Care: Time for paint maintenance'
  const message = renderNotificationMessage(setting.message, {
    plate: row.plate_number,
    service: svc?.name || 'Paint Maintenance',
    name: row.customer_name,
    branch: row.branch_slug,
  })

  const result = { ok: true, push: null, sms: null, title, message }

  if (channel === 'push' || channel === 'both') {
    if (row.customer_id) {
      const delivered = await deliverUserNotifications(db, {
        userIds: [row.customer_id],
        kind: 'maintenance_reminder',
        title,
        body: message,
        url: '/account/book?service=paint-maintenance',
        tag: `maintenance-${row.id}-${row.next_due_at}`,
        inbox: true,
        checkCustomerPrefs: true,
        sendPush: sendWebPushToUsers,
      })
      result.push = delivered.skipped ? { ok: false, status: 'muted' } : { ...delivered.push, inserted: delivered.inbox?.inserted || 0 }
    } else {
      result.push = { ok: false, status: 'no_customer_id' }
    }
  }

  const reachedInApp = Boolean(result.push?.inserted || result.push?.sent)
  let smsBlocked = null
  if (!reachedInApp) {
    smsBlocked = await maintenanceSmsBlocked(db, row)
    if (!smsBlocked) {
      const smsText = buildMaintenanceSms(row)
      const config = await loadNotificationConfig(db)
      result.sms = await sendSms({ phone: row.customer_phone, message: smsText, senderId: config.sms_sender_id })
      result.smsText = smsText
      await logMaintenanceSms(db, row, smsText, result.sms || {})
    } else {
      result.sms = { ok: false, status: 'skipped', providerResponse: smsBlocked }
    }
  }

  // Only a reminder that reached the customer counts. Stamping a muted or account-less car as "reminded"
  // hid it from the owner and pushed the next try 30 days out (found live, 24 Dec).
  result.delivered = Boolean(reachedInApp || result.sms?.ok)
  if (result.sms?.ok) result.channelUsed = 'sms'
  else if (reachedInApp) result.channelUsed = 'app'
  if (!result.delivered) {
    if (!smsBlocked && result.sms) result.reason = 'sms_failed'
    else if (!row.customer_id) result.reason = 'no_customer_account'
    else result.reason = result.push?.status === 'muted' || smsBlocked === 'sms_opted_out' ? 'muted' : 'not_delivered'
  }

  if (markNotified && result.delivered) {
    const { error: upErr } = await db
      .from('vehicle_maintenance_schedules')
      .update({ status: 'scheduled', last_notified_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', row.id)
    if (upErr) result.markError = upErr.message
  }

  return result
}
