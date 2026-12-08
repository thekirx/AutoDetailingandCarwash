import { QA_KEY_STORAGE, DEFAULT_QA_KEY, isDemoLoginEnabled, isDemoSite, storedQaKey } from './demoLogin.js'

/**
 * One-click demo sign-in, client half. Posts an account id and the stored QA key
 * to /api/demo-login; the server signs in and returns only the session.
 */
async function post(body) {
  return fetch('/api/demo-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function isTestOrVercelHost() {
  if (typeof window === 'undefined') return false
  try {
    const raw = window.location?.hostname || (window.location?.href ? new URL(window.location.href).hostname : '')
    const host = String(raw || '').toLowerCase()
    return isDemoSite(host) || host.endsWith('.localhost') || Boolean(import.meta.env?.DEV)
  } catch {
    return false
  }
}

export function isDemoLoginVisible() {
  if (typeof window === 'undefined') return isDemoLoginEnabled()
  if (isTestOrVercelHost()) {
    if (!storedQaKey() && DEFAULT_QA_KEY) {
      try {
        globalThis.localStorage?.setItem(QA_KEY_STORAGE, DEFAULT_QA_KEY)
      } catch {
        /* ignore storage access errors */
      }
    }
    return true
  }
  // Never expose easy login on the production custom domain (hakumautocare.com / www.hakumautocare.com)
  // even if a stale or forged key sits in localStorage.
  if (storedQaKey()) {
    try {
      globalThis.localStorage?.removeItem(QA_KEY_STORAGE)
    } catch {
      /* ignore storage access errors */
    }
  }
  return false
}

export async function demoSignIn(accountId) {
  const res = await post({ id: accountId, key: storedQaKey() })
  const data = await res.json().catch(() => ({}))
  if (res.status === 404 && storedQaKey() !== DEFAULT_QA_KEY) globalThis.localStorage?.removeItem(QA_KEY_STORAGE)
  if (!res.ok) throw new Error(res.status === 404 ? 'Demo sign-in is locked on this device' : data.error || 'Demo sign-in failed')
  return data
}

/**
 * Deepened single interface for switching into any demo account across LoginPage,
 * CustomerSignInPage, and VercelQuickRoleSwitcher. Refuses closed on non-demo hosts.
 */
export async function switchToDemoAccount(accountId, { supabaseClient, navigate, destination } = {}) {
  if (!isDemoLoginVisible()) {
    throw new Error('Demo sign-in is locked on this host')
  }
  const { access_token, refresh_token, email } = await demoSignIn(accountId)
  const { error: adoptError } = await supabaseClient.auth.setSession({ access_token, refresh_token })
  if (adoptError) throw adoptError
  const target = destination || (accountId === 'customer' ? '/account' : '/operations')
  const go = navigate || ((url) => window.location.assign(url))
  go(target)
  return { email, destination: target }
}

// Shared so a second call (React StrictMode re-runs effects in dev) waits for the first key check.
let unlocking = Promise.resolve()

/** Stores `?qa=<key>` if the server accepts it, strips it from the address bar, and reports whether chips are on. */
export async function unlockDemoLoginFromUrl() {
  if (typeof window === 'undefined') return isDemoLoginEnabled()
  if (!isTestOrVercelHost()) {
    if (storedQaKey()) {
      try {
        localStorage.removeItem(QA_KEY_STORAGE)
      } catch {
        /* ignore storage access errors */
      }
    }
    return false
  }
  let url
  try {
    url = new URL(window.location.href)
  } catch {
    return isDemoLoginVisible()
  }
  const key = url.searchParams.get('qa')
  if (key) {
    url.searchParams.delete('qa')
    if (window.history?.replaceState) {
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    }
    unlocking = post({ key, check: true })
      .then((res) => {
        if (res?.ok) {
          try {
            localStorage.setItem(QA_KEY_STORAGE, key)
          } catch {
            /* ignore storage access errors */
          }
        }
      })
      .catch(() => {})
    await unlocking
  }
  return isDemoLoginVisible()
}
