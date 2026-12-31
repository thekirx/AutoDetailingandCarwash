// Two guards for e2e/run.mjs (tests/e2eRunnerSafety.test.js).
import net from 'node:net'

/** How to stop a run and everything it started. Windows: taskkill the tree. Elsewhere: null = signal the group. */
export function stopTreeCommand(platform, pid) {
  return platform === 'win32' ? ['taskkill', ['/pid', String(pid), '/T', '/F']] : null
}

/**
 * Playwright reuses a server already on the port and then skips the build, so a left-over server makes a run test
 * an old build. Returns why the run must not start, or '' when it may.
 */
export function reuseRefusal({ target, port, listening, reuse, server }) {
  if (!['mock', 'local'].includes(target) || server === 'dev' || reuse || !listening) return ''
  return `[e2e] Port ${port} already has a server, so this run would skip the build and test an old build. ` +
    `Stop that server (it is usually left over from a stopped run), or set E2E_REUSE=1 if it is the current build on purpose.`
}

export function portListening(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host })
    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', () => resolve(false))
    socket.setTimeout(1500, () => { socket.destroy(); resolve(false) })
  })
}
