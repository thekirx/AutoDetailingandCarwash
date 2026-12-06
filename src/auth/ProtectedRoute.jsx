import { Navigate, Outlet, useLocation } from 'react-router-dom'
import AuthLoadingScreen from './AuthLoadingScreen'
import { useAuth } from './AuthProvider'

export default function ProtectedRoute({
  allowedRoles,
  redirectTo = '/operations/login',
  unauthorizedTo = '/operations/access-denied',
}) {
  const { user, profile, loading, retryAuth } = useAuth()
  const location = useLocation()
  const waiting = loading || (user && !profile)

  // Session without profile yet = still hydrating (never treat as unauthorized).
  if (waiting) {
    return <AuthLoadingScreen onRetry={retryAuth} slowAfterMs={8000} />
  }

  if (!user) {
    return <Navigate to={redirectTo} replace state={{ from: location }} />
  }

  if (allowedRoles?.length && !allowedRoles.includes(profile.role)) {
    return <Navigate to={unauthorizedTo} replace state={{ from: location, unauthorized: true }} />
  }

  return <Outlet />
}
