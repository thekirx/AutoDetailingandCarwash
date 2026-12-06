/**
 * Leaf reader for unified notification config in `app_settings` (`notification_config` + `sms_notifications`).
 */
import { adminClient as admin } from './supabaseAdmin.mjs'
import {
  NOTIFICATION_CONFIG_KEY,
  createDefaultNotificationConfig,
  resolveNotificationConfigRows,
} from '../src/lib/notificationConfig.js'

/** Safe config loader usable across backend dispatchers and crons (never throws on mock DBs). */
export async function loadNotificationConfig(db = admin()) {
  try {
    if (!db || typeof db.from !== 'function') return createDefaultNotificationConfig()
    const query = db.from('app_settings')?.select?.('key, value, updated_at')
    if (!query || typeof query.in !== 'function') return createDefaultNotificationConfig()
    const { data, error } = await query.in('key', [NOTIFICATION_CONFIG_KEY, 'sms_notifications'])
    if (error || !Array.isArray(data)) return createDefaultNotificationConfig()
    const configRow = data.find((r) => r.key === NOTIFICATION_CONFIG_KEY) || null
    const smsRow = data.find((r) => r.key === 'sms_notifications') || null
    return resolveNotificationConfigRows({ configRow, smsRow })
  } catch {
    return createDefaultNotificationConfig()
  }
}
