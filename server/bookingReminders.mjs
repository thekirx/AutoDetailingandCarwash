/**
 * 7 / 3 / 1 day reminders for detailing booked ahead (landing page or a confirmed date).
 * One send per offset per booking. The app first (inbox and Web Push). When the app reaches no one (no account,
 * or notices off), one BusyBee text instead (B-004, owner rule 28 Dec 2026: same as maintenance, D-041; a reminder
 * is a customer reminder, which the SMS policy allows). A failed text is retried on the next run.
 */
import { listUpcomingDetailingBookings } from './bookingRepo.mjs'
import { deliverUserNotifications, sendWebPushToUsers } from './webPush.mjs'
import { busybeeSendSms } from './busybee.mjs'
import { customerNotifyAllowed } from '../src/lib/ownerRevisionsPhase7.js'
import { smsNotificationsEnabledFromSetting } from '../src/lib/smsNotificationsToggle.js'
import { smsCarLabel, smsCustomerName } from '../src/lib/queueStatusSms.js'
import { loadNotificationConfig } from './notificationConfigApi.mjs'
import { isWithinQuietHours } from '../src/lib/notificationConfig.js'
import { isBookingBoardRow } from '../src/lib/serviceKinds.js'
import { manilaDayOf, manilaTodayISO } from '../src/lib/bookingLead.js'
import { daysUntilDue } from '../src/lib/paintMaintenance.js'
import { DETAILING_REMINDER_DAYS, detailingScheduleLabel, renderDetailingReminderSms } from '../src/lib/detailingBookingSms.js'

export function reminderOffset(scheduledStart, today = manilaTodayISO(), daysList = DETAILING_REMINDER_DAYS) {
  const day = manilaDayOf(scheduledStart)
  const left = daysUntilDue(day, today)
  const allowed = Array.isArray(daysList) && daysList.length ? daysList : DETAILING_REMINDER_DAYS
  return allowed.includes(left) ? left : null
}

/** "Hakum: Hi Ana, reminder: Ceramic Coating for your Toyota Veloz is tomorrow, Dec 29, 2026, 10:00 AM." One SMS part, plain characters. */
export function buildBookingReminderSms(booking, days) {
  const first = smsCustomerName(booking)
  const service = String(booking.service_name || booking.services?.name || 'detailing').slice(0, 40)
  const left = days === 1 ? 'tomorrow' : `in ${days} days`
  const when = detailingScheduleLabel(booking.scheduled_start)
  const text = `Hakum: ${first ? `Hi ${first}, r` : 'R'}eminder: ${service} for your ${smsCarLabel(booking)} is ${left}, ${when}.`
  const plain = text.replace(/[^\x20-\x7E]/g, ' ').replace(/\s{2,}/g, ' ').trim()
  return plain.length <= 160 ? plain : plain.slice(0, 157).trimEnd() + '...'
}

/** Why no text may go, or null when one may. */
async function reminderSmsBlocked(db, booking, config) {
  if (!String(booking.customer_phone || '').trim()) return 'no_phone'
  const { data: setting } = await db.from('app_settings').select('value').eq('key', 'sms_notifications').maybeSingle()
  if (!smsNotificationsEnabledFromSetting(setting?.value)) return 'sms_off'
  if (config.sms_enabled === false) return 'sms_off'
  if (booking.customer_id) {
    const { data: customer } = await db.from('customers').select('notify_sms, is_disabled').eq('id', booking.customer_id).maybeSingle()
    if (!customerNotifyAllowed(customer, 'sms')) return 'sms_opted_out'
  }
  return null
}

export async function runDetailingBookingReminders(db, today = manilaTodayISO(), { sendSms = busybeeSendSms } = {}) {
  const config = await loadNotificationConfig(db)
  if (config.booking_reminders_enabled === false) {
    return { ok: true, skipped: true, reason: 'disabled_by_admin', considered: 0, sent: 0, rows: [] }
  }
  if (isWithinQuietHours(config)) {
    return { ok: true, skipped: true, reason: 'quiet_hours', considered: 0, sent: 0, rows: [] }
  }

  const allowedDays =
    Array.isArray(config.booking_reminder_days) && config.booking_reminder_days.length
      ? config.booking_reminder_days
      : DETAILING_REMINDER_DAYS
  const maxDaysAhead = Math.max(...allowedDays, 1)

  const horizon = new Date(`${today}T00:00:00+08:00`)
  horizon.setUTCDate(horizon.getUTCDate() + maxDaysAhead + 1)
  const { data, error } = await listUpcomingDetailingBookings(db, {
    fromIso: `${today}T00:00:00+08:00`,
    toIso: horizon.toISOString(),
    limit: 400,
  })
  if (error) throw new Error(error.message)

  const due = (data || []).filter((row) => isBookingBoardRow(row) && reminderOffset(row.scheduled_start, today, allowedDays))
  const sent = []

  // Batch prior reminder lookup across all due bookings to avoid N+1 per-booking SELECTs.
  const priorSent = new Set()
  if (due.length) {
    const dueIds = due.map((row) => row.id)
    const eventTypes = allowedDays.map((d) => `booking_remind_${d}d`)
    const { data: priorRows } = await db
      .from('sms_events')
      .select('booking_id, event_type, status')
      .in('booking_id', dueIds)
      .in('event_type', eventTypes)
    for (const r of priorRows || []) {
      if (r.status === 'failed') continue // a failed text is tried again
      priorSent.add(`${r.booking_id}|${r.event_type}`)
    }
  }

  for (const booking of due) {
    const days = reminderOffset(booking.scheduled_start, today, allowedDays)
    const eventType = `booking_remind_${days}d`
    if (priorSent.has(`${booking.id}|${eventType}`)) continue

    const bookingWithService = {
      ...booking,
      service_name: booking.services?.name,
    }
    const message = renderDetailingReminderSms(bookingWithService, days)
    const title = days === 1 ? 'Detailing tomorrow' : `Detailing in ${days} days`

    let reachedInApp = false
    if (booking.customer_id) {
      const delivered = await deliverUserNotifications(db, {
        userIds: [booking.customer_id],
        kind: 'booking_status',
        title,
        body: message,
        url: '/account',
        tag: `booking-remind-${booking.id}-${days}`,
        inbox: true,
        checkCustomerPrefs: true,
        sendPush: config.push_notifications_enabled === false ? async () => ({ sent: 0, failed: 0, pruned: 0, subscriptions: 0 }) : sendWebPushToUsers,
      })
      reachedInApp = Boolean(delivered.inbox?.inserted || delivered.push?.sent)
    }

    // The app did not reach them: one text, if the shop, the customer and the booking allow it.
    let smsStatus = 'skipped'
    let providerResponse = reachedInApp ? 'reached_in_app' : null
    let smsText = message
    if (!reachedInApp) {
      const blocked = await reminderSmsBlocked(db, booking, config)
      if (blocked) {
        providerResponse = blocked
      } else {
        smsText = buildBookingReminderSms(bookingWithService, days)
        const result = (await sendSms({ phone: booking.customer_phone, message: smsText, senderId: config.sms_sender_id })) || {}
        smsStatus = result.status || (result.ok ? 'sent' : 'failed')
        providerResponse = result.providerResponse == null ? null : String(result.providerResponse).slice(0, 500)
      }
    }
    await db.from('sms_events').insert({
      phone: booking.customer_phone || '',
      message: smsText,
      event_type: eventType,
      booking_id: booking.id,
      customer_id: booking.customer_id || null,
      provider: 'busybee',
      status: smsStatus,
      provider_response: providerResponse,
      sent_at: smsStatus === 'sent' ? new Date().toISOString() : null,
    })
    sent.push({ id: booking.id, days, smsStatus })
  }

  return { ok: true, considered: due.length, sent: sent.length, rows: sent }
}
