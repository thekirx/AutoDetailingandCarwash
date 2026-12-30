/**
 * Let a promise finish after the HTTP reply has been sent.
 * On Vercel the function would be frozen once the reply ends, so the work is registered with the platform's own
 * `waitUntil` (the same hook the `@vercel/functions` package reads: the request context kept under a global symbol).
 * Anywhere else (the local dev server, tests) the Node process keeps running, so the promise just carries on.
 * A failure is logged, never thrown: nobody is waiting for it any more.
 */
export function runInBackground(work, label = 'background') {
  const safe = Promise.resolve(work).catch((err) => {
    console.warn(`[${label}] failed after the reply`, err?.message || err)
  })
  try {
    const ctx = globalThis[Symbol.for('@vercel/request-context')]?.get?.()
    if (typeof ctx?.waitUntil === 'function') ctx.waitUntil(safe)
  } catch {
    /* no platform hook: the promise still runs */
  }
  return safe
}
