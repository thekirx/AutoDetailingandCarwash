/**
 * GO / NO-GO for the live system.  npm run ready        (quick, read-only probes of production)
 *                                  npm run ready -- --full   (also unit tests, lint, build, secret scan)
 */
import { FULL_CHECKS, READY_CHECKS, runReadiness } from './qa/readiness.mjs'

const full = process.argv.includes('--full')
const r = await runReadiness({ checks: full ? FULL_CHECKS : READY_CHECKS })
for (const x of r.results) {
  const tag = x.status === 'pass' ? 'PASS' : x.status === 'warn' ? 'WARN' : 'FAIL'
  console.log(`${tag}  ${x.label}${x.status === 'pass' ? '' : `\n      ${x.detail}`}`)
}
console.log(`\n${r.go ? 'GO' : 'NO-GO'}: ${r.results.filter((x) => x.status === 'pass').length} of ${r.results.length} checks passed${full ? ' (full)' : ' (quick)'}`)
process.exitCode = r.go ? 0 : 1
