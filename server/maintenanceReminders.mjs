import { addDaysISO, manilaTodayISO } from '../src/lib/bookingLead.js'
import { maintenanceReminderDue } from '../src/lib/maintenanceReminderDue.js'
import { isWithinQuietHours } from '../src/lib/notificationConfig.js'
import { loadNotificationConfig } from './notificationConfigApi.mjs'
import { sendPaintMaintenanceReminder } from './paintMaintenanceNotify.mjs'

/** Monthly paint-maintenance reminders. The script and the cron call this. */
export async function runMaintenanceReminders(admin, now = new Date(), { sendSms } = {}) {
  const config = await loadNotificationConfig(admin)
  if (config.maintenance_reminders_enabled === false) {
    return { due: 0, sent: 0, failed: 0, skipped: true, reason: 'disabled_by_admin' }
  }
  if (isWithinQuietHours(config, now)) {
    return { due: 0, sent: 0, failed: 0, skipped: true, reason: 'quiet_hours' }
  }
  const today = manilaTodayISO(now)
  const leadDays = Number(config.maintenance_lead_days) || 30
  const intervalDays = Number(config.maintenance_interval_days) || 30
  const horizon = addDaysISO(today, leadDays)
  const { data, error } = await admin
    .from('vehicle_maintenance_schedules')
    .select(
      'id, plate_number, customer_name, customer_phone, customer_id, vehicle_id, booking_id, next_due_at, status, service_slug, branch_slug, program_key, last_notified_at',
    )
    .lte('next_due_at', horizon)
    .in('status', ['scheduled', 'notified'])
    .limit(200)
  if (error) throw new Error(error.message)

  const { data: settings } = await admin
    .from('notification_settings')
    .select('scope, service_id, branch_slug, channel, frequency_months, enabled, title, message')
    .eq('enabled', true)
  const { data: services } = await admin.from('services').select('id, slug, name')
  const servicesBySlug = new Map((services || []).map((row) => [String(row.slug || '').toLowerCase(), row]))

  const dueRows = (data || []).filter((item) => maintenanceReminderDue(item, today, { leadDays, intervalDays }))
  let sent = 0
  let failed = 0
  let reached = 0
  let bySms = 0
  const unreachedBy = {}
  for (const row of dueRows) {
    const result = await sendPaintMaintenanceReminder({
      db: admin,
      row,
      settings: settings || [],
      servicesBySlug,
      force: false,
      markNotified: true,
      ...(sendSms ? { sendSms } : {}),
    })
    if (!result.ok) {
      failed += 1
      continue
    }
    if (result.channelUsed === 'sms') bySms += 1
    if (result.delivered) reached += 1
    else unreachedBy[result.reason] = (unreachedBy[result.reason] || 0) + 1
    if (result.push?.sent) sent += result.push.sent
    if (result.sms?.ok) sent += 1
    if (result.push?.failed) failed += result.push.failed
    if (result.sms?.ok === false) failed += 1
  }
  const unreached = Object.values(unreachedBy).reduce((a, b) => a + b, 0)
  return { due: dueRows.length, sent, failed, reached, unreached, unreachedBy, bySms }
}
