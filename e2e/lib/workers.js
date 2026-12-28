// How many browsers Playwright runs at once (D-093). Every live target (local, vercel, prod) reads and writes the
// one production database, which is on Supabase's smallest compute, so live runs stay gentle: 2 at a time.
// The mocked backend is in memory and takes 8. E2E_WORKERS overrides both.
export function workerCount({ target = 'mock', env = {} } = {}) {
  const asked = Number.parseInt(env.E2E_WORKERS, 10)
  if (Number.isInteger(asked) && asked > 0) return asked
  if (env.CI) return 2
  return target === 'mock' ? 8 : 2
}
