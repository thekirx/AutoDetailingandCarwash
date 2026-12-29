/**
 * Map BusyBee /api/busybee health JSON into UI copy (CRM SMS panel & Super Admin Notifications).
 * Never dump raw provider blobs into the primary status line.
 */

export function extractBusybeeCredits(health) {
  if (!health?.ok) return null
  const raw =
    health.json?.Data?.[0]?.Credits ??
    health.json?.data?.[0]?.credits ??
    health.credits
  if (raw == null || String(raw).trim() === '') return null
  return String(raw).trim()
}

export function formatBusybeeBalance(health) {
  const raw = extractBusybeeCredits(health)
  if (!raw) return null
  const phpMatch = /^(?:PHP|₱)\s*([0-9]+(?:\.[0-9]+)?)$/i.exec(raw)
  if (phpMatch) {
    const amount = Number(phpMatch[1])
    if (Number.isFinite(amount)) {
      return `₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    }
  }
  return `${raw} credits`
}

export function busybeeProviderStatusLabel(health) {
  if (!health) return null
  if (health.ok) {
    const formatted = formatBusybeeBalance(health)
    return {
      tone: 'ok',
      text: formatted ? `Connected · ${formatted}` : 'Connected · balance ok',
    }
  }

  const code = Number(health.json?.ErrorCode ?? health.ErrorCode)
  if (code === 11) {
    return {
      tone: 'warn',
      text: 'IP not whitelisted on BrandTxt (ErrorCode 11) — check BrandTxt account settings.',
    }
  }
  if (code === 429 || health.status === 429 || health.http === 429) {
    return { tone: 'warn', text: 'BusyBee rate-limited — try again in a minute.' }
  }

  // The server answered (2xx) but gave no balance and no reason: reachable, so say what is actually missing.
  const answered = Number(health.http) >= 200 && Number(health.http) < 300
  if (answered && !health.json?.ErrorDescription && !health.providerResponse && !health.error) {
    return { tone: 'warn', text: 'BusyBee answered but sent no balance — open SMS settings to check the account.' }
  }

  const detail =
    health.json?.ErrorDescription ||
    health.providerResponse ||
    health.error ||
    (health.http ? `HTTP ${health.http}` : null)

  return {
    tone: 'error',
    text: detail
      ? `BusyBee unreachable — ${String(detail).slice(0, 160)}`
      : 'BusyBee unreachable — check BUSYBEE_API_BASE_URL and credentials.',
  }
}

/**
 * What the phone network confirmed (D-070). "Accepted" only means BrandTxt took and charged the text.
 * @param {{checked:number,delivered:number,unconfirmed:number,failed:number,level:string}|null} d from smsDeliveryHealth
 * @returns {{tone:'ok'|'warn', text:string}|null}
 */
export function formatSmsDeliveryHealth(d) {
  if (!d || !d.checked) return null
  const confirmed = Number(d.delivered) || 0
  if (d.level === 'ok') return { tone: 'ok', text: `${confirmed} of ${d.checked} recent texts confirmed by the phone network.` }
  return {
    tone: 'warn',
    text: `${confirmed} of ${d.checked} recent texts confirmed by the phone network. BusyBee accepted and charged them, but the network has not confirmed they reached a phone.`,
  }
}
