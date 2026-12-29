/**
 * BusyBee BrandTxT SMS client (busybeeapi.md — /api/v2|v3/SendSMS).
 * Secrets: BUSYBEE_API_KEY, BUSYBEE_CLIENT_ID, BUSYBEE_SENDER_ID, BUSYBEE_API_BASE_URL
 *
 * ponytail: many *.busybee.ph names currently park/redirect; wrong host returns HTML.
 * Set BUSYBEE_API_BASE_URL to the live portal API host from BusyBee (not a parked domain).
 */
function cfg() {
  const apiKey = process.env.BUSYBEE_API_KEY || process.env.SMS_PROVIDER_API_KEY
  const clientId = process.env.BUSYBEE_CLIENT_ID
  const senderId = process.env.BUSYBEE_SENDER_ID || 'HAKUM'
  const baseUrl = (process.env.BUSYBEE_API_BASE_URL || 'https://app.brandtxt.io').replace(/\/$/, '')
  return { apiKey, clientId, senderId, baseUrl }
}

function looksLikeParkingHtml(text) {
  const t = String(text || '')
  return (
    /<!DOCTYPE html|<html[\s>]/i.test(t) ||
    /window\.location\.replace/i.test(t) ||
    /survey-smiles|consentmanager|gdprAppliesGlobally/i.test(t)
  )
}

function parkingFailure(baseUrl, text, path) {
  return {
    ok: false,
    status: 'failed',
    providerResponse: `BusyBee host ${baseUrl} returned a website/parking page, not JSON API. Update BUSYBEE_API_BASE_URL to the API host from your BusyBee portal (and ask them to whitelist this server IP). Body: ${String(text).slice(0, 180)}`,
    httpStatus: 200,
    path,
  }
}

/**
 * Every send goes out with Is_Unicode=false, so typographic characters that creep in from
 * service names, edited templates or stock copy (… — – ’ “ ” ₱) would be garbled or rejected.
 * Map them to plain ASCII once, here, for every SMS the system sends.
 */
export function toSmsSafeText(text) {
  return String(text ?? '')
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u20B1/g, 'PHP ')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
}

/** Normalize PH mobiles to digits BusyBee expects (63XXXXXXXXXX). */
export function normalizePhMobile(phone) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('63') && digits.length >= 12) return digits
  if (digits.startsWith('0') && digits.length >= 11) return `63${digits.slice(1)}`
  if (digits.length === 10 && digits.startsWith('9')) return `63${digits}`
  return digits
}

/**
 * Classify BrandTxt / BusyBee JSON for ops (customer reminder SMS).
 * ErrorCode 11 = egress IP not on BrandTxt whitelist — permanent live blocker until fixed.
 */
export function busybeeErrorKind(providerResponse) {
  let json = providerResponse
  if (typeof providerResponse === 'string') {
    try {
      json = JSON.parse(providerResponse)
    } catch {
      return /unauthorized\s*ip/i.test(providerResponse) ? 'unauthorized_ip' : 'unknown'
    }
  }
  const code = Number(json?.ErrorCode ?? json?.errorCode)
  if (code === 0) return 'ok'
  if (code === 11) return 'unauthorized_ip'
  if (code === 429) return 'rate_limited'
  if (Number.isFinite(code)) return 'provider'
  return 'unknown'
}

/**
 * What a BrandTxt MessageStatus report really proves (D-070).
 * Network reports come back later (and rounded to the minute); a DELIVRD stamped the exact second of the
 * submit was never confirmed by the phone network, so it is 'unconfirmed', not delivered.
 * @returns {'delivered'|'unconfirmed'|'failed'|'pending'|'no_report'}
 */
export function smsDeliveryVerdict(report) {
  if (!report || typeof report !== 'object') return 'no_report'
  const status = String(report.Status || '').toUpperCase()
  if (status === 'DELIVRD') return report.DoneDate && report.DoneDate === report.SubmitDate ? 'unconfirmed' : 'delivered'
  if (['FAILED', 'UNDELIV', 'REJECTD', 'EXPIRED', 'DELETED'].includes(status)) return 'failed'
  return status ? 'pending' : 'no_report'
}

/** BrandTxt's delivery report for one MessageId (GET /api/v2/MessageStatus), or null. Keys never leave this function. */
export async function busybeeMessageStatus(messageId) {
  const { apiKey, clientId, baseUrl } = cfg()
  if (!apiKey || !clientId || !messageId) return null
  const qs = new URLSearchParams({ ApiKey: apiKey, ClientId: clientId, MessageId: String(messageId) }).toString()
  const res = await fetch(`${baseUrl}/api/v2/MessageStatus?${qs}`, {
    method: 'GET',
    headers: { Accept: 'application/json', 'User-Agent': 'HakumAutoCare/1.0' },
    signal: AbortSignal.timeout(15000),
  })
  const json = await res.json().catch(() => null)
  return Number(json?.ErrorCode) === 0 && json?.Data && typeof json.Data === 'object' ? json.Data : null
}

export async function busybeeBalance() {
  const { apiKey, clientId, baseUrl } = cfg()
  if (!apiKey || !clientId) throw new Error('BusyBee credentials missing')

  const scrub = (s) =>
    String(s || '')
      .replaceAll(apiKey, '[redacted]')
      .replaceAll(clientId, '[redacted]')

  const tryParse = (res, text) => {
    if (res.status === 429 || /too many requests/i.test(text)) {
      return { ok: false, status: 429, json: { ErrorCode: 429, ErrorDescription: 'Too many requests' }, baseUrl }
    }
    if (looksLikeParkingHtml(text)) {
      return {
        ok: false,
        status: res.status,
        json: {
          ErrorCode: -2,
          ErrorDescription: `Parked/wrong host (${baseUrl}). Set BUSYBEE_API_BASE_URL to your live BusyBee API.`,
          raw: true,
        },
        baseUrl,
      }
    }
    let json = null
    try {
      json = JSON.parse(text)
    } catch {
      json = { ErrorCode: -1, ErrorDescription: scrub(text).slice(0, 200), raw: true }
    }
    return { ok: res.ok && Number(json?.ErrorCode) === 0, status: res.status, json, baseUrl }
  }

  // BrandTxt app.brandtxt.io exposes GET /api/v2/Balance (POST returns 404). Scrub keys on error.
  try {
    const qs = new URLSearchParams({ ApiKey: apiKey, ClientId: clientId }).toString()
    const res = await fetch(`${baseUrl}/api/v2/Balance?${qs}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'HakumAutoCare/1.0',
      },
      signal: AbortSignal.timeout(20000),
    })
    return tryParse(res, await res.text())
  } catch (err) {
    return {
      ok: false,
      status: 0,
      json: { ErrorCode: -1, ErrorDescription: scrub(err?.message || err) },
      baseUrl,
    }
  }
}

/** `relay` when BUSYBEE_RELAY_URL is set (fixed egress); otherwise `direct` BrandTxt. */
export function resolveBusybeeSendMode() {
  return process.env.BUSYBEE_RELAY_URL?.trim() ? 'relay' : 'direct'
}

/**
 * Send one SMS directly to BrandTxt (caller must have a whitelisted egress IP).
 * @returns {{ ok: boolean, status: string, providerResponse: string, messageId?: string }}
 */
export async function busybeeSendSmsDirect({ phone, message }) {
  const { apiKey, clientId, senderId, baseUrl } = cfg()
  if (!apiKey || !clientId) {
    return { ok: false, status: 'skipped', providerResponse: 'BusyBee credentials not configured' }
  }
  const mobile = normalizePhMobile(phone)
  if (!mobile) return { ok: false, status: 'failed', providerResponse: 'Invalid phone' }
  if (!message?.trim()) return { ok: false, status: 'failed', providerResponse: 'Empty message' }
  message = toSmsSafeText(message)

  // Prefer v2 first — live DLR showed DELIVRD on v2; several v3 accepts stayed Report Not Found.
  const bodies = [
    {
      path: '/api/v2/SendSMS',
      body: {
        ApiKey: apiKey,
        ClientId: clientId,
        SenderId: senderId,
        Message: message.trim(),
        MobileNumbers: mobile,
        Is_Unicode: false,
        Is_Flash: false,
        IsRegisteredForDelivery: true,
        SchedTime: '',
        GroupId: '',
      },
    },
    {
      path: '/api/v3/SendSMS',
      body: {
        apiKey,
        clientId,
        senderId,
        message: message.trim(),
        mobileNumbers: mobile,
        is_Unicode: false,
        is_Flash: false,
        isRegisteredForDelivery: true,
      },
    },
  ]

  let last = { ok: false, status: 'failed', providerResponse: 'No attempt' }
  for (const attempt of bodies) {
    try {
      const res = await fetch(`${baseUrl}${attempt.path}`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'HakumAutoCare/1.0',
        },
        body: JSON.stringify(attempt.body),
        signal: AbortSignal.timeout(25000),
      })
      const text = await res.text()
      if (res.status === 429 || /too many requests/i.test(text)) {
        return {
          ok: false,
          status: 'rate_limited',
          providerResponse: text.slice(0, 500),
          httpStatus: 429,
          path: attempt.path,
        }
      }
      if (looksLikeParkingHtml(text)) {
        last = parkingFailure(baseUrl, text, attempt.path)
        continue
      }
      let json = null
      try {
        json = JSON.parse(text)
      } catch {
        json = null
      }
      const errorCode = json?.ErrorCode ?? json?.errorCode
      const ok = res.ok && (errorCode === 0 || errorCode === '0')
      last = {
        ok: Boolean(ok),
        status: ok ? 'sent' : 'failed',
        providerResponse: text.slice(0, 1500),
        messageId: json?.Data?.[0]?.MessageId || json?.data?.[0]?.messageId || null,
        httpStatus: res.status,
        path: attempt.path,
        errorCode: errorCode == null ? null : Number(errorCode),
        errorKind: busybeeErrorKind(text),
      }
      if (ok) return last
      // Unauthorized IP will fail every path — stop early with a clear kind.
      if (last.errorKind === 'unauthorized_ip') return last
    } catch (err) {
      last = { ok: false, status: 'failed', providerResponse: String(err.message || err), errorKind: 'unknown' }
    }
  }
  return last
}

async function busybeeSendSmsViaRelay({ phone, message }) {
  const url = process.env.BUSYBEE_RELAY_URL?.trim()
  const secret = process.env.BUSYBEE_RELAY_SECRET || ''
  if (!url) {
    return { ok: false, status: 'failed', providerResponse: 'BUSYBEE_RELAY_URL missing', path: 'relay' }
  }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'HakumAutoCare/1.0',
      },
      body: JSON.stringify({ phone, message, secret }),
      signal: AbortSignal.timeout(25000),
    })
    const text = await res.text()
    let json = null
    try {
      json = JSON.parse(text)
    } catch {
      return {
        ok: false,
        status: 'failed',
        providerResponse: text.slice(0, 500),
        path: 'relay',
        httpStatus: res.status,
      }
    }
    return {
      ok: Boolean(json?.ok),
      status: json?.status || (json?.ok ? 'sent' : 'failed'),
      providerResponse: json?.providerResponse || text.slice(0, 1500),
      messageId: json?.messageId || null,
      path: 'relay',
      httpStatus: res.status,
      errorCode: json?.errorCode ?? null,
      errorKind: json?.errorKind || busybeeErrorKind(json?.providerResponse || text),
    }
  } catch (err) {
    return {
      ok: false,
      status: 'failed',
      providerResponse: String(err.message || err),
      path: 'relay',
      errorKind: 'unknown',
    }
  }
}

/**
 * Send one SMS via BusyBee — relay (fixed egress) or direct BrandTxt.
 * @returns {{ ok: boolean, status: string, providerResponse: string, messageId?: string }}
 */
export async function busybeeSendSms(args) {
  if (resolveBusybeeSendMode() === 'relay') return busybeeSendSmsViaRelay(args)
  return busybeeSendSmsDirect(args)
}
