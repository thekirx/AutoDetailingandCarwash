/** Day crew pay, read by the server from Daily Sheets the person cannot read directly. */
import { getAccessTokenFresh } from '@/lib/authToken'

export async function fetchMyDayPay() {
  const token = await getAccessTokenFresh()
  if (!token) throw new Error('Please sign in again.')
  const resp = await fetch('/api/staff?operation=my-day-pay', { headers: { Authorization: `Bearer ${token}` } })
  const body = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new Error(body?.error || 'Could not load your pay')
  return body
}
