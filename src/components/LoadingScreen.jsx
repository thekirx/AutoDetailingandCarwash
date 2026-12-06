import AuthLoadingScreen from '../auth/AuthLoadingScreen'

export default function LoadingScreen({ label, onRetry, slowAfterMs = 0 } = {}) {
  return (
    <AuthLoadingScreen
      label={label}
      onRetry={onRetry}
      slowAfterMs={slowAfterMs}
      surfaceClassName="bg-[var(--color-surface-cinematic)] text-[var(--color-text-inverse)]"
    />
  )
}
