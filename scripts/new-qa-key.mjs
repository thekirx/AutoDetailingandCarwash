/**
 * Make a new private QA key for one-click demo sign-in on the Vercel test link (D-081).
 *   npm run qa:newkey
 * Run it in YOUR terminal. It prints the key once and the hash. Nothing is saved or sent anywhere.
 *   1. Vercel -> Project hakumauto -> Settings -> Environment Variables:
 *        DEMO_LOGIN_KEY_SHA256 = <the hash>            (Production + Preview), then redeploy
 *   2. Keep the key in your password manager. Open the Vercel link once per device with ?qa=<key>.
 *   3. For test runs: set HAKUM_QA_KEY=<key> in your shell (never in a file).
 */
import { makeQaKey } from './qa/envProbe.mjs'

const { key, hash } = makeQaKey()
console.log('\nKEY  (private - keep it in a password manager, never in a file or chat):')
console.log('  ' + key)
console.log('\nHASH (goes into Vercel as DEMO_LOGIN_KEY_SHA256; it cannot be turned back into the key):')
console.log('  ' + hash)
console.log('\nThen redeploy, open  https://hakumauto.vercel.app/operations/login?qa=<key>  once per device, and run  npm run probe:envs\n')
