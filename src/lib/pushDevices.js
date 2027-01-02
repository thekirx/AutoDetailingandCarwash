/** B-035: plain words for how many phones a customer has signed up for alerts. Empty when unknown. */
export function pushDevicesLabel(count) {
  if (count == null || !Number.isFinite(Number(count))) return ''
  const n = Number(count)
  if (n <= 0) return 'No phone signed up yet'
  return `${n} phone${n === 1 ? '' : 's'} signed up`
}

/** Ask the server how many phones a customer has signed up. Returns null when it cannot be read. */
export async function fetchPushDevices(customerId) {
  if (!customerId) return null
  try {
    // Loaded here so the wording helper above can be unit tested without the Supabase client.
    const { getAccessTokenFresh } = await import('@/lib/authToken')
    const token = await getAccessTokenFresh()
    const res = await fetch('/api/push-devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ customer_ids: [customerId] }),
    })
    if (!res.ok) return null
    const data = await res.json().catch(() => ({}))
    const n = data?.devices?.[customerId]
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}
