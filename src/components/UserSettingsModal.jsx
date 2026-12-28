import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Cake, Eye, EyeOff, KeyRound, LogOut, Mail, Moon, Phone, Plus, Settings, Sun, Smartphone, Wallet } from 'lucide-react'
import { useTheme } from 'next-themes'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { getAccessTokenFresh } from '@/lib/authToken'
import { loadUserSettings, saveSmsOptIn } from '@/lib/userSettings'
import PushToggle from '@/components/PushToggle'
import VehicleMakeModelFields from '@/components/VehicleMakeModelFields'
import { PRICING_SIZES } from '@/lib/servicePricing'
import { useAuth } from '@/auth/AuthProvider'
import { canAccessMyAdvances } from '@/auth/permissions'
import { isSyntheticCustomerEmail } from '@/lib/customerOnboarding'
import { phoneDigits, plateValidationError, PLATE_FIELD_HINT } from '@/lib/customerAuth'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { BIRTHDAY_GIFT_LABEL } from '@/lib/birthdayPerk'
import { loadCashAdvanceLedger } from '@/lib/dailySheetApi'
import { cashAdvanceBalances } from '@/lib/cashAdvanceBalance'
import { formatAccounting } from '@/lib/dailySheet'
import { Badge } from '@/components/ui/badge'
import { checkedWrite } from '@/lib/checkedWrite'

async function portalAction(action, payload) {
  const token = await getAccessTokenFresh()
  if (!token) throw new Error('Sign in again.')
  const res = await fetch('/api/customer-portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...payload }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || 'Request failed')
  return body
}

/**
 * Shared settings for customer + ops (theme, push, SMS, email, password; garage for customers).
 * @param {'customer'|'ops'} [audience]
 */
export default function UserSettingsModal({
  open,
  onOpenChange,
  profile,
  onUpdated,
  initialTab = 'alerts',
  audience = 'customer',
  showGarage = false,
}) {
  const { theme, setTheme, resolvedTheme } = useTheme()
  const { signOut, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const [tab, setTab] = useState(initialTab)
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [birthday, setBirthday] = useState('')
  const birthdayLocked = Boolean(profile?.date_of_birth_locked_at && profile?.date_of_birth)
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [showPw2, setShowPw2] = useState(false)
  const [smsOptIn, setSmsOptIn] = useState(true)
  const [smsBusy, setSmsBusy] = useState(false)
  const [car, setCar] = useState({ plate_number: '', vehicle_make: '', vehicle_model: '', vehicle_type: 'medium', color: '' })
  const [mounted, setMounted] = useState(false)
  const [caBalance, setCaBalance] = useState(null)

  const isCustomer = audience === 'customer' || showGarage
  const showMyAdvances = !isCustomer && Boolean(profile?.id) && canAccessMyAdvances(profile)
  const customerBirthdayLocked = isCustomer && Boolean(profile?.date_of_birth)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!open) return
    setEmail(isSyntheticCustomerEmail(profile?.email) ? '' : profile?.email || '')
    setPhone(profile?.phone || '')
    setBirthday(profile?.date_of_birth ? String(profile.date_of_birth).slice(0, 10) : '')
    setPassword('')
    setPassword2('')
    setCar({ plate_number: '', vehicle_make: '', vehicle_model: '', vehicle_type: 'medium', color: '' })
    setTab(initialTab || 'alerts')
    if (isCustomer) {
      loadUserSettings()
        .then((s) => setSmsOptIn(s.sms_opt_in !== false))
        .catch((err) => {
          toast.error(err?.message || 'Could not load notification settings')
        })
    }

    if (showMyAdvances) {
      loadCashAdvanceLedger(profile?.branch_slug || null, profile.id)
        .then((rows) => {
          const balances = cashAdvanceBalances(rows)
          setCaBalance(balances[0] || null)
        })
        .catch((err) => {
          setCaBalance(null)
          toast.error(err?.message || 'Could not load cash advance balance')
        })
    } else {
      setCaBalance(null)
    }
  }, [open, profile, initialTab, isCustomer, showMyAdvances])

  async function toggleSms(next) {
    setSmsBusy(true)
    try {
      await saveSmsOptIn(next)
      setSmsOptIn(next)
      toast.success(next ? 'SMS alerts on' : 'SMS alerts off')
    } catch (err) {
      toast.error(err.message || 'Could not save SMS preference')
    } finally {
      setSmsBusy(false)
    }
  }

  async function saveEmail(e) {
    e.preventDefault()
    const trimmed = email.trim().toLowerCase()
    if (!trimmed || !trimmed.includes('@') || isSyntheticCustomerEmail(trimmed)) {
      toast.error('Enter a real personal email address.')
      return
    }
    setBusy(true)
    try {
      const { error } = await supabase.auth.updateUser({ email: trimmed })
      if (error) throw error
      if (isCustomer) {
        await portalAction('sync-email', { email: trimmed })
      } else if (profile?.id) {
        const { error: staffErr } = await checkedWrite(supabase.from('staff_profiles').update({ login_email: trimmed }).eq('id', profile.id))
        if (staffErr) throw staffErr
      }
      toast.success('Check your inbox to confirm the new email')
      onUpdated?.()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function savePhone(e) {
    e.preventDefault()
    if (isCustomer) {
      const digits = phoneDigits(phone.trim())
      if (digits.length < 10 || digits.length > 13) {
        toast.error('Enter a valid PH mobile number (e.g. 09171234567).')
        return
      }
    }
    setBusy(true)
    try {
      if (isCustomer) {
        await portalAction('update-phone', { phone: phone.trim() })
      } else {
        const { data, error } = await supabase.rpc('save_own_staff_phone', { p_phone: phone.trim() })
        if (error) throw error
        if (data?.ok === false) throw new Error(data.error || 'Could not save phone')
        setPhone(data?.phone || phone.trim())
      }
      toast.success('Phone updated')
      onUpdated?.()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function savePassword(e) {
    e.preventDefault()
    if (password.length < 8) {
      toast.error('Use at least 8 characters')
      return
    }
    if (password !== password2) {
      toast.error('Passwords do not match')
      return
    }
    setBusy(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      toast.success('Password updated')
      setPassword('')
      setPassword2('')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function saveCar(e) {
    e.preventDefault()
    const plateError = plateValidationError(car.plate_number)
    if (plateError) {
      toast.error(plateError)
      return
    }
    setBusy(true)
    try {
      await portalAction('add-vehicle', car)
      toast.success('Car saved to your garage')
      setCar({ plate_number: '', vehicle_make: '', vehicle_model: '', vehicle_type: 'medium', color: '' })
      onUpdated?.()
      onOpenChange(false)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const tabs = [
    ['alerts', 'Alerts'],
    ['account', 'Account'],
    ...(showGarage ? [['car', 'Garage']] : []),
  ]

  const dark = mounted && (resolvedTheme === 'dark' || theme === 'dark')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={
          isCustomer
            ? 'account-sheet-modal max-h-[92svh] gap-0 overflow-y-auto p-0 sm:max-w-lg'
            : 'max-h-[92svh] gap-0 overflow-y-auto p-0 sm:max-w-lg'
        }
      >
        <div className={isCustomer ? 'account-modal-head' : 'border-b border-border bg-muted/40 px-5 py-4'}>
          <span className={isCustomer ? 'account-modal-badge' : 'mb-2 inline-flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground'} aria-hidden>
            <Settings className="size-5" />
          </span>
          <DialogHeader className="gap-1 text-left">
            <p className={`text-[10px] font-extrabold tracking-[0.22em] uppercase ${isCustomer ? 'text-white/60' : 'text-muted-foreground'}`}>
              Settings
            </p>
            <DialogTitle className={isCustomer ? 'text-xl text-white' : 'text-xl'}>
              {isCustomer ? 'Your Hakum account' : 'Your preferences'}
            </DialogTitle>
            <DialogDescription className={isCustomer ? 'text-white/75' : undefined}>
              {isCustomer ? 'Theme, push & status SMS alerts, email, and password.' : 'Theme, push alerts, email, and password.'}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div
          className={
            isCustomer
              ? `account-seg ${showGarage ? 'account-seg-3' : 'account-seg-2'} mx-4 mt-4 sm:mx-5`
              : 'mx-4 mt-4 flex gap-1 rounded-xl border border-border bg-muted/50 p-1 sm:mx-5'
          }
          role="tablist"
          aria-label="Settings sections"
        >
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={
                isCustomer
                  ? `account-seg-btn ${tab === id ? 'is-active' : ''}`
                  : `flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${tab === id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`
              }
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {tab === 'alerts' ? (
            <div className="space-y-4">
              {/* Staff screens are always light (fixed Daylight design, src/lib/forcedTheme.js): no choice to offer. */}
              {audience === 'ops' ? null : (
              <div className="space-y-2">
                <p className="text-sm font-semibold">Appearance</p>
                <p className="text-sm text-muted-foreground">Switch light or dark for this device.</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={!dark ? 'default' : 'outline'}
                    className="min-h-11"
                    onClick={() => setTheme('light')}
                  >
                    <Sun data-icon="inline-start" />
                    Light
                  </Button>
                  <Button
                    type="button"
                    variant={dark ? 'default' : 'outline'}
                    className="min-h-11"
                    onClick={() => setTheme('dark')}
                  >
                    <Moon data-icon="inline-start" />
                    Dark
                  </Button>
                </div>
              </div>
              )}

              <div className={audience === 'ops' ? 'space-y-2' : 'space-y-2 border-t border-border pt-4'}>
                <p className="text-sm font-semibold">Push notifications</p>
                <p className="text-sm text-muted-foreground">
                  Visit and floor updates on this device when allowed.
                </p>
                <div className={`rounded-xl border border-border p-3 ${isCustomer ? 'border-primary/12 bg-primary/[0.06]' : 'bg-muted/40'}`}>
                  <PushToggle audience={audience === 'ops' ? 'ops' : 'customer'} surface="light" />
                </div>
              </div>

              {isCustomer ? (
                <div className="space-y-2 border-t border-border pt-4">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Smartphone className="size-4" aria-hidden />
                    SMS notifications
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Text booking &amp; queue status updates to your phone when SMS is enabled for the shop.
                  </p>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={smsOptIn}
                    aria-label="SMS alerts"
                    disabled={smsBusy}
                    onClick={() => toggleSms(!smsOptIn)}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-semibold transition ${
                      smsOptIn ? 'border-primary/30 bg-primary/10 text-foreground' : 'border-border bg-muted/30 text-muted-foreground'
                    }`}
                  >
                    <span>{smsOptIn ? 'SMS alerts on' : 'SMS alerts off'}</span>
                    <span
                      className={`relative h-6 w-11 rounded-full transition ${smsOptIn ? 'bg-primary' : 'bg-muted-foreground/40'}`}
                      aria-hidden
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition ${smsOptIn ? 'translate-x-5' : ''}`}
                      />
                    </span>
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'account' ? (
            <div className="space-y-5">
              {showMyAdvances ? (
                <div className="rounded-2xl border border-border bg-card p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Wallet className="size-4 text-primary" aria-hidden />
                      <span className="text-sm font-bold text-foreground">Cash advance & debt balance</span>
                    </div>
                    <Badge variant={caBalance && caBalance.remainingMinor > 0 ? 'destructive' : 'outline'}>
                      {caBalance && caBalance.remainingMinor > 0 ? 'Active Debt' : 'Paid Up / No Debt'}
                    </Badge>
                  </div>

                  <div>
                    <p className="text-2xl font-bold tabular-nums text-foreground">
                      {caBalance && caBalance.givenMinor > 0 ? formatAccounting(caBalance.remainingMinor) : formatAccounting(0)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {caBalance && caBalance.remainingMinor > 0
                        ? 'You have an outstanding cash advance debt to be repaid at the branch.'
                        : caBalance && caBalance.givenMinor > 0
                          ? 'All cash advances have been fully paid up.'
                          : 'You currently have no cash advance on record.'}
                    </p>
                  </div>

                  {caBalance && caBalance.givenMinor > 0 ? (
                    <div className="flex items-center justify-between border-t border-border pt-2 text-xs text-muted-foreground">
                      <span>Total given: <strong className="text-foreground">{formatAccounting(caBalance.givenMinor)}</strong></span>
                      <span>Total repaid: <strong className="text-foreground">{formatAccounting(caBalance.repaidMinor)}</strong></span>
                    </div>
                  ) : null}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full min-h-10 text-xs font-semibold"
                    onClick={() => {
                      onOpenChange(false)
                      navigate('/operations/my-advances')
                    }}
                  >
                    View cash advance history & requests →
                  </Button>
                </div>
              ) : null}

              <form onSubmit={saveEmail} className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Mail className="size-4 text-primary" aria-hidden />
                  Email
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="set-email">Login email</Label>
                  <Input id="set-email" type="email" required className="min-h-11" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <Button type="submit" className={isCustomer ? 'account-btn account-btn-primary min-h-11 w-full' : 'min-h-11 w-full'} disabled={busy}>
                  Update email
                </Button>
              </form>

              {isCustomer ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    if (customerBirthdayLocked) return
                    setBusy(true)
                    try {
                      await portalAction('update-birthday', { date_of_birth: birthday.trim() })
                      toast.success(birthday.trim() ? 'Birthday saved' : 'Birthday cleared')
                      onUpdated?.()
                    } catch (err) {
                      toast.error(err.message)
                    } finally {
                      setBusy(false)
                    }
                  }}
                  className="space-y-3 border-t border-border pt-5"
                >
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <Cake className="size-4 text-primary" aria-hidden />
                    Birthday
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {customerBirthdayLocked
                      ? `Locked after the first save. You receive one ${BIRTHDAY_GIFT_LABEL} every birthday.`
                      : `On your birthday you get a greeting and one ${BIRTHDAY_GIFT_LABEL} at any Hakum branch. Locks after your first save.`}
                  </p>
                  <div className="grid gap-1.5">
                    <Label htmlFor="set-bday">Date of birth</Label>
                    <Input
                      id="set-bday"
                      type="date"
                      className="min-h-11"
                      value={birthday}
                      disabled={customerBirthdayLocked || busy}
                      onChange={(e) => setBirthday(e.target.value)}
                    />
                  </div>
                  {!customerBirthdayLocked ? (
                    <Button type="submit" className="account-btn account-btn-primary min-h-11 w-full" disabled={busy}>
                      Save birthday
                    </Button>
                  ) : null}
                </form>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    if (!birthday.trim()) {
                      toast.error('Pick your date of birth.')
                      return
                    }
                    setBusy(true)
                    try {
                      const { data, error } = await supabase.rpc('save_own_staff_birthday', {
                        p_date: birthday.trim(),
                      })
                      if (error) throw error
                      if (data?.ok === false) throw new Error(data.error || 'Could not save birthday')
                      toast.success(data?.locked ? 'Birthday saved and locked' : 'Birthday saved')
                      await refreshProfile?.()
                      onUpdated?.()
                    } catch (err) {
                      toast.error(err.message)
                    } finally {
                      setBusy(false)
                    }
                  }}
                  className="space-y-3 border-t border-border pt-5"
                >
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <Cake className="size-4 text-primary" aria-hidden />
                    Birthday
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {birthdayLocked
                      ? 'Locked after the first save. Ask Super Admin only if it must change.'
                      : 'Required for every employee, including admins. Locks after you save once.'}
                  </p>
                  <div className="grid gap-1.5">
                    <Label htmlFor="set-staff-bday">Date of birth</Label>
                    <Input
                      id="set-staff-bday"
                      type="date"
                      className="min-h-11"
                      value={birthday}
                      disabled={birthdayLocked || busy}
                      onChange={(e) => setBirthday(e.target.value)}
                    />
                  </div>
                  {!birthdayLocked ? (
                    <Button type="submit" className="min-h-11 w-full" disabled={busy}>
                      Save birthday
                    </Button>
                  ) : null}
                </form>
              )}

              <form onSubmit={savePhone} className="space-y-3 border-t border-border pt-5">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Phone className="size-4 text-primary" aria-hidden />
                  Phone
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="set-phone">Mobile number</Label>
                  <Input id="set-phone" inputMode="tel" required className="min-h-11" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <p className="text-xs text-muted-foreground">
                  {isCustomer
                    ? 'Used for visit status SMS when the shop has SMS on.'
                    : 'Your mobile number on file. Managers can also update it on People.'}
                </p>
                <Button
                  type="submit"
                  className={isCustomer ? 'account-btn account-btn-primary min-h-11 w-full' : 'min-h-11 w-full'}
                  disabled={busy}
                >
                  Update phone
                </Button>
              </form>

              <form onSubmit={savePassword} className="space-y-3 border-t border-border pt-5">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <KeyRound className="size-4 text-primary" aria-hidden />
                  Password
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="set-pw">New password</Label>
                  <div className="relative">
                    <Input id="set-pw" type={showPw ? 'text' : 'password'} autoComplete="new-password" className="min-h-11 pr-11" value={password} onChange={(e) => setPassword(e.target.value)} />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                      aria-label={showPw ? 'Hide new password' : 'Show new password'}
                      onClick={() => setShowPw((v) => !v)}
                    >
                      {showPw ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                    </button>
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="set-pw2">Confirm password</Label>
                  <div className="relative">
                    <Input id="set-pw2" type={showPw2 ? 'text' : 'password'} autoComplete="new-password" className="min-h-11 pr-11" value={password2} onChange={(e) => setPassword2(e.target.value)} />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                      aria-label={showPw2 ? 'Hide confirm password' : 'Show confirm password'}
                      onClick={() => setShowPw2((v) => !v)}
                    >
                      {showPw2 ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                    </button>
                  </div>
                </div>
                <Button type="submit" className={isCustomer ? 'account-btn account-btn-primary min-h-11 w-full' : 'min-h-11 w-full'} disabled={busy}>
                  Change password
                </Button>
              </form>

              <div className="space-y-3 border-t border-border pt-5">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <LogOut className="size-4 text-primary" aria-hidden />
                  Session
                </div>
                <p className="text-sm text-muted-foreground">Sign out on this device and clear the saved session.</p>
                <Button
                  type="button"
                  variant="destructive"
                  className={isCustomer ? 'account-btn min-h-11 w-full' : 'min-h-11 w-full'}
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true)
                    try {
                      await signOut()
                      onOpenChange?.(false)
                      if (isCustomer) navigate('/signin', { replace: true })
                      toast.success('Signed out')
                    } catch (err) {
                      toast.error(err.message || 'Unable to sign out')
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  Log out
                </Button>
              </div>
            </div>
          ) : null}

          {tab === 'car' && showGarage ? (
            <form onSubmit={saveCar} className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Prefer adding plates in-person or at POS. Use this only if you already know your plate.
              </p>
              <div className="grid gap-1.5">
                <Label htmlFor="car-plate">Plate / sticker</Label>
                <Input id="car-plate" required className="min-h-11" value={car.plate_number} onChange={(e) => setCar((c) => ({ ...c, plate_number: e.target.value }))} placeholder="ABC 1234 or CS 123456" />
                <p className="text-xs text-muted-foreground">{PLATE_FIELD_HINT}</p>
              </div>
              <VehicleMakeModelFields
                make={car.vehicle_make}
                model={car.vehicle_model}
                onMakeChange={(vehicle_make) => setCar((c) => ({ ...c, vehicle_make }))}
                onModelChange={(vehicle_model) => setCar((c) => ({ ...c, vehicle_model }))}
                onSizeSuggest={(vehicle_type) => setCar((c) => ({ ...c, vehicle_type }))}
                variant="public"
                makeLabel="Brand"
                modelLabel="Model"
              />
              <div className="grid gap-1.5">
                <Label htmlFor="car-size">Car size</Label>
                <select
                  id="car-size"
                  className="flex h-11 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                  value={car.vehicle_type || 'medium'}
                  onChange={(e) => setCar((c) => ({ ...c, vehicle_type: e.target.value }))}
                >
                  {PRICING_SIZES.map((sz) => (
                    <option key={sz.slug} value={sz.slug}>
                      {sz.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">Filled from make and model. You can change it.</p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="car-color">Color (optional)</Label>
                <Input id="car-color" className="min-h-11" value={car.color} onChange={(e) => setCar((c) => ({ ...c, color: e.target.value }))} />
              </div>
              <DialogFooter className="pt-1 sm:flex-col">
                <Button type="submit" className="account-btn account-btn-primary min-h-12 w-full" disabled={busy}>
                  <Plus data-icon="inline-start" />
                  {busy ? 'Saving…' : 'Save plate'}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
