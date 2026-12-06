import { Navigate } from 'react-router-dom'
import AuthLoadingScreen from './AuthLoadingScreen'
import { useAuth } from './AuthProvider'
import { allowRoute } from './permissions'

/** Gates an ops page by allowRoute key (permissions matrix). */
export default function OpsRoleGate({ routeKey, children }) {
  const { user, profile, loading, retryAuth } = useAuth()
  const waiting = loading || (user && !profile)

  if (waiting) {
    return <AuthLoadingScreen onRetry={retryAuth} slowAfterMs={8000} />
  }
  if (!allowRoute(profile, routeKey)) {
    return <Navigate to="/operations/access-denied" replace />
  }
  return children
}
