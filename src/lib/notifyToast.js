/** What to add to a status-change toast about the customer's text. See tests/smsToastSuffix.test.js. */
export function smsToastSuffix(notify) {
  if (notify?.smsDeferred) return ' · SMS on its way'
  if (notify?.sms?.ok) return ' · SMS sent'
  return ''
}
