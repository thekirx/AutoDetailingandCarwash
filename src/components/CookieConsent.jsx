import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  COOKIE_CONSENT_OPEN_EVENT,
  needsCookieConsentPrompt,
  openCookieConsentPrompt,
  shouldSuppressCookieConsent,
  writeCookieConsent,
} from '@/lib/cookieConsent'

function isShopTvPath(pathname) {
  return /\/queue\/[^/]+\/tv\/?$/.test(String(pathname || ''))
}

export default function CookieConsent() {
  const { pathname } = useLocation()
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return false
    return needsCookieConsentPrompt()
  })

  useEffect(() => {
    const reopen = () => setVisible(true)
    window.addEventListener(COOKIE_CONSENT_OPEN_EVENT, reopen)
    return () => window.removeEventListener(COOKIE_CONSENT_OPEN_EVENT, reopen)
  }, [])

  const shown = visible && !isShopTvPath(pathname) && !shouldSuppressCookieConsent(pathname)
  const bannerRef = useRef(null)

  // While the banner shows, the page keeps its height free at the bottom, so the last links and a focused
  // control can always be scrolled clear of it (WCAG 2.4.11 Focus not obscured; D-013).
  useEffect(() => {
    const el = bannerRef.current
    const root = document.documentElement
    if (!shown || !el) return undefined
    const sync = () => root.style.setProperty('--cookie-consent-h', `${Math.ceil(el.getBoundingClientRect().height)}px`)
    sync()
    root.classList.add('has-cookie-consent')
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(sync) : null
    ro?.observe(el)
    return () => {
      ro?.disconnect()
      root.classList.remove('has-cookie-consent')
      root.style.removeProperty('--cookie-consent-h')
    }
  }, [shown])

  if (!shown) return null

  const choose = (choice) => {
    writeCookieConsent(choice)
    setVisible(false)
  }

  return (
    <div ref={bannerRef} className="cookie-consent" role="dialog" aria-labelledby="cookie-consent-title" aria-describedby="cookie-consent-copy">
      <div className="cookie-consent-inner">
        <div className="cookie-consent-copy">
          <p id="cookie-consent-title" className="cookie-consent-title">We use cookies</p>
          <p id="cookie-consent-copy">
            Hakum uses essential cookies to keep you signed in and remember site preferences.
            Optional cookies are reserved for future analytics — none are loaded until we enable them.
            See our{' '}
            <Link to="/cookies">Cookie Policy</Link>
            {' '}and{' '}
            <Link to="/privacy">Privacy Policy</Link>.
          </p>
        </div>
        <div className="cookie-consent-actions">
          <button type="button" className="cookie-consent-secondary" onClick={() => choose('necessary')}>
            Necessary only
          </button>
          <button type="button" className="cookie-consent-primary" onClick={() => choose('accepted')}>
            Accept all
          </button>
        </div>
      </div>
    </div>
  )
}

export function CookiePreferencesButton({ className = 'cookie-prefs-btn' }) {
  return (
    <button type="button" className={className} onClick={() => openCookieConsentPrompt()}>
      Cookie preferences
    </button>
  )
}
