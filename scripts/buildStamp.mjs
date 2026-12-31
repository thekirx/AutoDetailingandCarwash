// What the build says about itself in /version.json: a version (for the "new version" prompt), the build time and
// the commit, so after a push scripts/after-push.mjs can tell when the main domain serves it.
import { execSync } from 'node:child_process'

const git = () => execSync('git rev-parse HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })

export function buildCommit(env = process.env, readGit = git) {
  if (env.VERCEL_GIT_COMMIT_SHA) return env.VERCEL_GIT_COMMIT_SHA
  try { return String(readGit()).trim() || 'unknown' } catch { return 'unknown' }
}

export function versionPayload({ version, commit, now = new Date() }) {
  return JSON.stringify({ version, builtAt: now.toISOString(), commit })
}
