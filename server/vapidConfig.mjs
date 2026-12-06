/**
 * Standalone VAPID key diagnostics helper (leaf module to avoid push/config import cycles).
 * VAPID_* env only — never expose private key to the client.
 */
import webpush from 'web-push'

export function diagnoseVapidConfig(env = process.env) {
  const serverPublic = String(env.VAPID_PUBLIC_KEY || '').trim()
  const vitePublic = String(env.VITE_VAPID_PUBLIC_KEY || '').trim()
  const effectivePublic = serverPublic || vitePublic
  const privateKey = String(env.VAPID_PRIVATE_KEY || '').trim()
  const subject = String(env.VAPID_SUBJECT || 'mailto:ops@hakumautocare.com').trim()
  const publicKeyMatch = serverPublic && vitePublic ? serverPublic === vitePublic : Boolean(effectivePublic)

  if (!effectivePublic || !privateKey) {
    return {
      configured: false,
      valid: false,
      publicKeyMatch,
      subject,
      serverPublicKeyPrefix: effectivePublic ? effectivePublic.slice(0, 10) : null,
      error: !effectivePublic ? 'VAPID_PUBLIC_KEY is not set on server.' : 'VAPID_PRIVATE_KEY is not set on server.',
    }
  }

  try {
    webpush.setVapidDetails(subject, effectivePublic, privateKey)
    return {
      configured: true,
      valid: true,
      publicKeyMatch,
      subject,
      serverPublicKeyPrefix: effectivePublic.slice(0, 10),
      error: publicKeyMatch ? null : 'VAPID_PUBLIC_KEY and VITE_VAPID_PUBLIC_KEY do not match on server.',
    }
  } catch (err) {
    return {
      configured: true,
      valid: false,
      publicKeyMatch,
      subject,
      serverPublicKeyPrefix: effectivePublic.slice(0, 10),
      error: String(err?.message || err),
    }
  }
}
