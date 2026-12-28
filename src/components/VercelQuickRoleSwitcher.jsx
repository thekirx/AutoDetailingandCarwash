import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ArrowLeftRight, Check, Search, UserCheck, X } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { CUSTOMER_DEMO_CARD, OPS_DEMO_CARDS } from '../lib/demoAccountCards'
import { fetchDemoEmails, isDemoLoginVisible, switchToDemoAccount } from '../lib/demoSignIn'

function isTvDisplayPath(pathname) {
  return /\/queue\/[^/]+\/tv\/?$/.test(String(pathname || ''))
}

/**
 * Compact floating QA role switcher for rapid multi-role testing.
 * Strictly gated to *.vercel.app and localhost via isDemoLoginVisible() —
 * renders zero DOM nodes on www.hakumautocare.com and any custom domain.
 */
export default function VercelQuickRoleSwitcher() {
  const { pathname } = useLocation()
  const { user, profile } = useAuth()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [switchingId, setSwitchingId] = useState('')
  const [error, setError] = useState('')
  // id -> address, from the server and only for a key holder (D-082); {} until then, so no card is marked "current".
  const [emails, setEmails] = useState({})

  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const allAccounts = useMemo(
    () => [
      ...OPS_DEMO_CARDS.map((a) => ({ ...a, group: 'Team' })),
      { ...CUSTOMER_DEMO_CARD, group: 'Customer' },
    ],
    [],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allAccounts
    return allAccounts.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        String(a.hint || '').toLowerCase().includes(q),
    )
  }, [allAccounts, query])

  const isCustomerAuthPath = pathname === '/signin' || pathname === '/signup'
  const sitsAtBottom = isDemoLoginVisible() && !isTvDisplayPath(pathname) && !isCustomerAuthPath

  useEffect(() => {
    if (!sitsAtBottom) return undefined
    let cancelled = false
    fetchDemoEmails().then((map) => { if (!cancelled) setEmails(map) })
    return () => { cancelled = true }
  }, [sitsAtBottom, user?.id])

  // D-071: on phones the switch sits in its own strip at the bottom (styles.css: html.has-qa-switch), so it never covers the page's last button.
  useEffect(() => {
    if (!sitsAtBottom) return undefined
    const root = document.documentElement
    root.classList.add('has-qa-switch')
    return () => root.classList.remove('has-qa-switch')
  }, [sitsAtBottom])

  if (!isDemoLoginVisible()) return null
  if (isTvDisplayPath(pathname)) return null
  const activeEmail = String(user?.email || profile?.email || '').toLowerCase()
  const activeAccount = activeEmail ? allAccounts.find((a) => String(emails[a.id] || '').toLowerCase() === activeEmail) : undefined
  const activeBadge = activeAccount?.label || (profile?.role ? String(profile.role) : 'Guest')

  const handleSwitch = async (account) => {
    if (switchingId) return
    setError('')
    setSwitchingId(account.id)
    try {
      await switchToDemoAccount(account.id, { supabaseClient: supabase })
    } catch (err) {
      setError(err?.message || 'Quick role switch failed')
      setSwitchingId('')
    }
  }

  const positionClass = isCustomerAuthPath
    ? 'top-[4.75rem] right-3 flex flex-col items-end'
    : 'bottom-[calc(0.5rem+env(safe-area-inset-bottom))] left-2 md:bottom-3 md:left-auto md:right-3 md:flex md:flex-col md:items-end'

  const triggerButton = (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      aria-expanded={open}
      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-primary px-2.5 text-[11px] font-bold whitespace-nowrap text-primary-foreground shadow-md transition-transform hover:opacity-95 active:scale-[0.98]"
    >
      {activeAccount ? <UserCheck className="size-3.5 shrink-0" aria-hidden /> : <ArrowLeftRight className="size-3.5 shrink-0" aria-hidden />}
      <span>QA Switch</span>
      <span className="hidden max-w-28 truncate rounded-full bg-background/20 px-2 py-0.5 text-[10px] font-semibold sm:inline">
        {activeBadge}
      </span>
    </button>
  )

  return (
    <div
      data-testid="vercel-quick-role-switcher"
      className={`fixed z-[60] print:hidden ${positionClass}`}
    >
      {isCustomerAuthPath ? triggerButton : null}
      {open ? (
        <div
          role="dialog"
          aria-label="Quick QA role switcher"
          className={`${isCustomerAuthPath ? 'mt-2' : 'mb-2'} flex max-h-[70vh] w-[min(20rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl border border-border bg-background text-foreground shadow-xl`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/60 px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold uppercase tracking-wider text-foreground">QA Quick Login</p>
              <p className="truncate text-[11px] text-muted-foreground">
                Active: {activeBadge}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close QA role switcher"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>

          <div className="border-b border-border px-3 py-2">
            <label className="relative block">
              <span className="sr-only">Filter demo accounts</span>
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter role or branch…"
                className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </label>
            {error ? (
              <p role="alert" className="mt-1.5 text-[11px] font-medium text-destructive">
                {error}
              </p>
            ) : null}
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {filtered.map((acct) => {
              const isCurrent = activeEmail && String(emails[acct.id] || '').toLowerCase() === activeEmail
              const isBusy = switchingId === acct.id
              return (
                <button
                  key={acct.id}
                  type="button"
                  disabled={Boolean(switchingId)}
                  onClick={() => handleSwitch(acct)}
                  data-qa-switch-id={acct.id}
                  className={`flex w-full items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    isCurrent
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-transparent hover:border-border hover:bg-muted/70'
                  } disabled:opacity-60`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-foreground">
                        {isBusy ? `Switching to ${acct.label}…` : acct.label}
                      </span>
                      <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {acct.group}
                      </span>
                    </div>
                    {acct.hint ? (
                      <p className="truncate text-[11px] text-muted-foreground">{acct.hint}</p>
                    ) : null}
                  </div>
                  {isCurrent ? <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> : null}
                </button>
              )
            })}
            {!filtered.length ? (
              <p className="px-2 py-4 text-center text-xs text-muted-foreground">No matching QA account.</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {!isCustomerAuthPath ? triggerButton : null}
    </div>
  )
}
