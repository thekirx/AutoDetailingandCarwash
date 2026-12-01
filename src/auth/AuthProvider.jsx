import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { keepSameProfile, shouldReloadProfile } from '../lib/session'
import {
  OPS_LOGIN_ROLES,
  canAccessPos,
  canEditQueueOperations,
  canManageCrew,
  canUseOperations,
  canViewAssignedTasks,
  canViewQueueOperations,
  isAdmin,
  isSuperAdmin,
} from './permissions'
import { resolveProfileWithCustomRole } from '../lib/roleDefinitions'
import { getLocalCalendarDate } from '../lib/localCalendarDate'
import { resolveEffectiveRole } from '../lib/ownerRevisionsPhase7'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  // Whose profile is already on screen; lets a repeat SIGNED_IN refresh quietly.
  const loadedUserIdRef = useRef(null)
  useEffect(() => {
    loadedUserIdRef.current = profile?.id || null
  }, [profile?.id])
  const [loading, setLoading] = useState(true)

  const loadProfile = useCallback(async (user, { quiet = false } = {}) => {
    if (!user) {
      setProfile(null)
      return null
    }

    const { data: staffProfile, error: staffError } = await supabase
      .from('staff_profiles')
      .select('id, full_name, role, branch_slug, phone, is_active, permission_grants, attendance_enabled, geofence_enabled, employment_type, custom_role_key, date_of_birth, date_of_birth_locked_at, role_definitions(role_key, label, baseline_template, grants, is_active)')
      .eq('id', user.id)
      .eq('is_active', true)
      .eq('is_archived', false)
      .maybeSingle()

    if (staffError) throw staffError
    if (staffProfile) {
      const { data: assigns, error: assignErr } = await supabase
        .from('staff_branch_assignments')
        .select('branch_slug')
        .eq('staff_id', user.id)
      if (assignErr) {
        console.warn('[auth] branch assignments unavailable', assignErr.message || assignErr)
      }
      const branch_slugs = (assigns || []).map((a) => a.branch_slug).filter(Boolean)
      let next = {
        ...staffProfile,
        permission_grants: staffProfile.permission_grants || {},
        branch_slugs: branch_slugs.length ? branch_slugs : staffProfile.branch_slug ? [staffProfile.branch_slug] : [],
        email: user.email,
        source: 'staff_profiles',
        base_role: staffProfile.role,
      }
      const def = staffProfile.role_definitions
      if (def?.is_active !== false && def?.role_key) {
        next = resolveProfileWithCustomRole(next, def)
        next.base_role = next.role
      }
      // Day-scoped temp TL (staff_role_overrides) — Manila calendar date only
      try {
        const today = getLocalCalendarDate()
        const { data: overrides } = await supabase
          .from('staff_role_overrides')
          .select('staff_id, role, branch_slug, on_date')
          .eq('staff_id', user.id)
          .eq('on_date', today)
        const effective = resolveEffectiveRole(next, overrides || [], today)
        const ov = (overrides || []).find((o) => String(o.staff_id) === String(user.id)) || overrides?.[0]
        if (effective && effective !== next.role) {
          next = {
            ...next,
            role: effective,
            role_override: ov || null,
            // Multi-branch: stamp override branch so TL queue scope works that day
            branch_slug: next.branch_slug || ov?.branch_slug || next.branch_slug,
            branch_slugs:
              next.branch_slugs?.length
                ? next.branch_slugs
                : ov?.branch_slug
                  ? [ov.branch_slug]
                  : next.branch_slugs,
          }
        }
      } catch (overrideErr) {
        console.warn('[auth] role override unavailable', overrideErr?.message || overrideErr)
      }
      setProfile((prev) => keepSameProfile(prev, next))
      return next
    }

    const { data, error } = await supabase
      .from('customers')
      .select('id, full_name, email, phone, date_of_birth, role, is_archived')
      .eq('id', user.id)
      .eq('is_archived', false)
      .maybeSingle()

    if (error) throw error
    if (data && (OPS_LOGIN_ROLES.includes(data.role) || data.role === 'customer')) {
      const next = { ...data, branch_slug: null, source: 'customers' }
      setProfile((prev) => keepSameProfile(prev, next))
      return next
    }

    // ponytail: never trust user_metadata.role — clients can set it via updateUser (CUST-H7)
    if (!quiet) setProfile(null)
    return null
  }, [])

  useEffect(() => {
    let active = true

    const initialize = async () => {
      const { data } = await supabase.auth.getSession()
      if (!active) return

      setSession(data.session)
      try {
        await loadProfile(data.session?.user)
      } catch (err) {
        console.warn('[auth] profile load failed', err?.message || err)
        if (active && !data.session?.user) setProfile(null)
      } finally {
        if (active) setLoading(false)
      }
    }

    initialize()

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return

      if (!shouldReloadProfile(event)) {
        setSession(nextSession)
        if (event === 'SIGNED_OUT' || !nextSession?.user) setProfile(null)
        return
      }

      if (event === 'SIGNED_OUT') {
        setSession(null)
        setProfile(null)
        setLoading(false)
        return
      }

      // Supabase re-emits SIGNED_IN when the tab regains focus. For the user
      // already on screen that is not a new sign-in: refresh the profile in
      // the background instead of blanking the app (which wiped open forms).
      if (event === 'SIGNED_IN' && nextSession?.user?.id && nextSession.user.id === loadedUserIdRef.current) {
        setSession(nextSession)
        loadProfile(nextSession.user, { quiet: true }).catch((err) => {
          console.warn('[auth] profile refresh failed', err?.message || err)
        })
        return
      }

      // Mark loading before session so ProtectedRoute never sees user+!profile+!loading.
      setLoading(true)
      setSession(nextSession)
      queueMicrotask(() => {
        loadProfile(nextSession?.user)
          .catch((err) => {
            console.warn('[auth] profile load failed', err?.message || err)
            if (!nextSession?.user) setProfile(null)
          })
          .finally(() => {
            if (active) setLoading(false)
          })
      })
    })

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      supabase.auth.getSession().then(({ data }) => {
        if (!active) return
        setSession(data.session)
        if (data.session?.user) {
          loadProfile(data.session.user, { quiet: true }).catch(() => {})
        }
      })
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      active = false
      listener.subscription.unsubscribe()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [loadProfile])

  // Live RBAC: Super Admin grant/branch edits apply without re-login
  useEffect(() => {
    const userId = session?.user?.id
    if (!userId) return undefined

    const channel = supabase
      .channel(`rbac-profile-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'staff_profiles', filter: `id=eq.${userId}` },
        () => {
          loadProfile(session.user, { quiet: true }).catch((err) => {
            console.warn('[auth] rbac profile refresh failed', err?.message || err)
          })
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'staff_branch_assignments', filter: `staff_id=eq.${userId}` },
        () => {
          loadProfile(session.user, { quiet: true }).catch((err) => {
            console.warn('[auth] rbac branch refresh failed', err?.message || err)
          })
        },
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [session?.user?.id, session?.user, loadProfile])

  const signOut = useCallback(async () => {
    // Global clears refresh token server-side so other tabs/devices drop the session.
    const { error } = await supabase.auth.signOut({ scope: 'global' })
    if (error) {
      const local = await supabase.auth.signOut({ scope: 'local' })
      if (local.error) throw local.error
    }
    setSession(null)
    setProfile(null)
  }, [])

  const refreshProfile = useCallback(async () => {
    if (!session?.user) return null
    return loadProfile(session.user, { quiet: true })
  }, [loadProfile, session?.user])

  const retryAuth = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await supabase.auth.getSession()
      setSession(data.session)
      if (data.session?.user) await loadProfile(data.session.user)
      else setProfile(null)
    } catch (err) {
      console.warn('[auth] retry failed', err?.message || err)
    } finally {
      setLoading(false)
    }
  }, [loadProfile])

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      role: profile?.role ?? 'public',
      isStaff: canUseOperations(profile),
      isAdmin: isAdmin(profile),
      isSuperAdmin: isSuperAdmin(profile),
      canManageQueue: canEditQueueOperations(profile),
      canManageCrew: canManageCrew(profile),
      canViewQueueOperations: canViewQueueOperations(profile),
      canViewAssignedTasks: canViewAssignedTasks(profile),
      canUseOperations: canUseOperations(profile),
      canUsePos: canAccessPos(profile),
      canUseFuturePOS: canAccessPos(profile),
      loading,
      signOut,
      refreshProfile,
      retryAuth,
    }),
    [session, profile, loading, signOut, refreshProfile, retryAuth],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
