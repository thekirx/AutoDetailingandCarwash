// One Playwright config for every end-to-end run.
//
//   E2E_TARGET=mock    scripted backend, nothing leaves the machine (CI, every change)      npm run e2e:mock
//   E2E_TARGET=local   localhost dev server on the real Supabase project                      npm run e2e:local
//   E2E_TARGET=vercel  the *.vercel.app link (set E2E_BASE_URL and HAKUM_QA_KEY)              npm run e2e:vercel
//   E2E_TARGET=prod    hakumautocare.com, read-only smoke (you sign in once: npm run e2e:signin) npm run e2e:prod
//
// Devices are projects. Each spec is tagged (@walk, @access, @journey, @tv, @p:<persona>) and each device
// project picks the tests that matter on that device, so the matrix stays fast:
//   desktop-1440  everything                 iphone-390   everything except @access (viewport-free)
//   laptop-1024   admin personas' pages      tablet-768   counter/floor personas' pages
//   android-412   floor + customer pages      tv-1920      the shop TV board
// Docs: docs/system/TESTING.md
import { defineConfig, devices } from '@playwright/test'
import process from 'node:process'
import { workerCount } from './e2e/lib/workers.js'

const TARGET = process.env.E2E_TARGET || 'mock'
const MOCK = TARGET === 'mock'
// Separate ports so a live run can never reuse the mocked preview server (or the reverse).
const PORT = Number(process.env.E2E_PORT || (MOCK ? 4174 : 4175))
const BASE = process.env.E2E_BASE_URL || {
  mock: `http://127.0.0.1:${PORT}`,
  local: `http://127.0.0.1:${PORT}`,
  prod: 'https://hakumautocare.com',
}[TARGET]
if (!BASE) throw new Error(`E2E_TARGET=${TARGET} needs E2E_BASE_URL (e.g. the Vercel preview link)`)
// iPhone uses real WebKit once it is installed (npx playwright install webkit); until then Chromium with the iPhone profile.
const IPHONE_ENGINE = process.env.E2E_WEBKIT === '1' ? 'webkit' : 'chromium'

const admins = 'boss|asa|admin|opslead|sales|marketing|investor|video'
const floor = 'tl|admin|crew|detailer|customer'
const phoneUsers = 'crew|tl|detailer|customer|guest'

const testDirs = MOCK ? ['e2e/mock', 'e2e/matrix'] : ['e2e/live', 'e2e/matrix']

export default defineConfig({
  testDir: '.',
  testMatch: testDirs.map((d) => `${d}/**/*.spec.js`),
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0, // a flaky test is a bug to fix, not to hide
  workers: workerCount({ target: TARGET, env: process.env }),
  timeout: 90_000,
  expect: { timeout: 8_000 },
  // E2E_OUT gives a run its own folder, so two runs at once never clear each other's results.
  outputDir: `${process.env.E2E_OUT || 'e2e/.output'}/results`,
  reporter: [
    ['list'],
    ['html', { outputFolder: `${process.env.E2E_OUT || 'e2e/.output'}/report`, open: 'never' }],
    ['./e2e/reporters/catalog-reporter.js'],
  ],
  use: {
    baseURL: BASE,
    actionTimeout: 6_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop-1440', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'iphone-390', grepInvert: /@access|@desktop-only|@tv\b/, use: { ...devices['iPhone 14'], browserName: IPHONE_ENGINE } },
    { name: 'laptop-1024', grep: new RegExp(`@walk @p:(${admins})\\b`), use: { ...devices['Desktop Chrome'], viewport: { width: 1024, height: 700 } } },
    { name: 'tablet-768', grep: new RegExp(`@walk @p:(${floor})\\b`), use: { ...devices['iPad Mini'], browserName: 'chromium' } },
    { name: 'android-412', grep: new RegExp(`@walk @p:(${phoneUsers})\\b`), use: { ...devices['Pixel 7'] } },
    { name: 'tv-1920', grep: /@tv\b/, use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } } },
    // Other browser engines, only for the tests that are about the browser itself (notifications, push, voice).
    // E2E_FIREFOX_PATH: a Firefox build already on disk, when Playwright's own build is not installed yet.
    { name: 'firefox-1280', grep: /@browsers\b/, use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 }, ...(process.env.E2E_FIREFOX_PATH ? { launchOptions: { executablePath: process.env.E2E_FIREFOX_PATH } } : {}) } },
    { name: 'webkit-1280', grep: /@browsers\b/, use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } } },
  ],
  // Mocked runs serve a production build (vite build + preview): pages load in well under a second instead of
  // compiling on demand, and the bundle users get is the one under test. E2E_SERVER=dev uses the dev server.
  // Live local runs use the dev server, which mounts the /api routes including the localhost QA sign-in.
  webServer: TARGET === 'mock' || TARGET === 'local'
    ? {
        // mock and local both serve a production build unless E2E_SERVER=dev (local keys: see e2e/run.mjs).
        command: process.env.E2E_SERVER !== 'dev'
          // Each port builds into its own folder, so a mock run never rebuilds the bundle a live run is serving.
          ? `npx vite build --logLevel warn --outDir e2e/.output/dist-${PORT} && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort --outDir e2e/.output/dist-${PORT}`
          : `npm run dev -- --host 127.0.0.1 --port ${PORT} --strictPort`,
        url: BASE,
        reuseExistingServer: !process.env.CI,
        timeout: 300_000,
      }
    : undefined,
})
