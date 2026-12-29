/**
 * Did the phone network confirm our latest texts? (D-070)
 * "sent" in sms_events only means BrandTxt accepted (and charged) the text. This asks BrandTxt's MessageStatus
 * for the newest accepted texts and counts them with smsDeliveryVerdict, so the Owner's BusyBee card can say
 * "0 of 8 confirmed" instead of looking healthy while nothing reaches a phone. Read-only: sends nothing.
 */
import { busybeeMessageStatus, smsDeliveryVerdict } from './busybee.mjs'

/** @param {string[]} verdicts results of smsDeliveryVerdict */
export function summarizeSmsDelivery(verdicts = []) {
  const count = (v) => verdicts.filter((x) => x === v).length
  const s = {
    checked: verdicts.length,
    delivered: count('delivered'),
    unconfirmed: count('unconfirmed'),
    failed: count('failed'),
    pending: count('pending'),
    noReport: count('no_report'),
  }
  s.level = !s.checked ? 'none' : s.unconfirmed || s.failed ? 'warn' : 'ok'
  return s
}

const messageIdOf = (row) => {
  try {
    return JSON.parse(row.provider_response)?.Data?.[0]?.MessageId || null
  } catch {
    return null
  }
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} db service client
 * @param {{ limit?: number, hours?: number, fetchStatus?: (id: string) => Promise<object|null> }} [opts]
 */
export async function smsDeliveryHealth(db, { limit = 8, hours = 48, fetchStatus = busybeeMessageStatus } = {}) {
  const since = new Date(Date.now() - hours * 3600_000).toISOString()
  const { data } = await db
    .from('sms_events')
    .select('id, provider_response, created_at')
    .eq('provider', 'busybee')
    .eq('status', 'sent')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(limit)
  const verdicts = []
  for (const row of data || []) {
    const id = messageIdOf(row)
    let report = null
    if (id) {
      try {
        report = await fetchStatus(id)
      } catch {
        report = null
      }
    }
    verdicts.push(smsDeliveryVerdict(report))
  }
  return summarizeSmsDelivery(verdicts)
}
