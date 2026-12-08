/** Cookie preference storage — localStorage only (no third-party trackers wired yet). */
export const COOKIE_CONSENT_KEY = 'hakum_cookie_consent'
export const COOKIE_CONSENT_VERSION = 1
export const COOKIE_CONSENT_OPEN_EVENT = 'hakum:cookie-consent-open'

export function readCookieConsent() {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.version !== COOKIE_CONSENT_VERSION) return null
    if (parsed.choice !== 'accepted' && parsed.choice !== 'necessary') return null
    return parsed
  } catch {
    return null
  }
}

export function writeCookieConsent(choice) {
  if (choice !== 'accepted' && choice !== 'necessary') {
    throw new Error('Invalid cookie consent choice.')
  }
  const payload = { version: COOKIE_CONSENT_VERSION, choice, at: new Date().toISOString() }
  localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(payload))
  return payload
}

export function clearCookieConsent() {
  localStorage.removeItem(COOKIE_CONSENT_KEY)
}

export function needsCookieConsentPrompt() {
  return readCookieConsent() == null
}

/** Re-open the cookie banner from footer / cookies policy. */
export function openCookieConsentPrompt() {
  clearCookieConsent()
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_OPEN_EVENT))
  }
}

/** Suppress the public cookie banner on internal staff operations routes and shop TV displays. */
export function shouldSuppressCookieConsent(pathname) {
  const path = String(pathname || '')
  if (/^\/operations(\/|$)/.test(path)) return true
  if (/\/queue\/[^/]+\/tv\/?$/.test(path)) return true
  return false
}
