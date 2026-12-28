import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'

export default [
  {
    ignores: [
      'dist',
      '.vercel',
      '.worktrees',
      'public/push-sw.js',
      'dev-dist',
      'docs/_assets/**',
      'design-mocks/**',
      'tmp-*.mjs',
      'scratch/**',
      'e2e/.output/**',
      '.auth/**',
    ],
  },
  {
    settings: { react: { version: 'detect' } },
  },
  js.configs.recommended,
  react.configs.flat.recommended,
  react.configs.flat['jsx-runtime'],
  reactHooks.configs['recommended-latest'],
  reactRefresh.configs.vite,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: { ecmaVersion: 'latest', ecmaFeatures: { jsx: true }, sourceType: 'module' },
    },
    settings: { react: { version: 'detect' } },
    rules: {
      'react/prop-types': 'off',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Node/API tooling — not browser
    files: ['api/**/*.{js,mjs}', 'server/**/*.{js,mjs}', 'scripts/**/*.{js,mjs}', 'tests/**/*.{js,mjs}', 'vite.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['**/src/auth/AuthProvider.jsx', '**/src/components/HakumAuthShell.jsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    files: ['**/src/components/PPFVisualizer.jsx'],
    // React Three Fiber JSX properties describe Three.js objects, not DOM nodes.
    rules: { 'react/no-unknown-property': 'off' },
  },
  {
    // Puppeteer page.evaluate / screenshot helpers embed browser globals in Node files.
    files: [
      'scripts/export-flowcharts-pdf.mjs',
      'scripts/export-user-stories-pdf.mjs',
      'scripts/verify-owner-pdf-charts.mjs',
      'scripts/responsive-validation.mjs',
      'scripts/screenshot-audit.mjs',
      'scripts/e2e-ui-money.mjs',
      'scripts/e2e-ui-p0.mjs',
      'scripts/e2e-revision-qa.mjs',
      'scripts/e2e-live-mutations.mjs',
      'scripts/e2e-ui-forms.mjs',
      'scripts/e2e-role-qa.mjs',
      'scripts/e2e-role-qa-wave.mjs',
      'scripts/check-sheet-ui.mjs',
      'scripts/probe-bookings-401.mjs',
      'scripts/probe-session-scrub-401.mjs',
      'scripts/e2e-nav-walk.mjs',
      'scripts/e2e-push-real.mjs',
      'scripts/push-audit-events.mjs',
      'scripts/e2e-money-path-ui.mjs',
      'scripts/e2e-lifecycle-flops.mjs',
      'scripts/e2e-lifecycle-day.mjs',
      'scripts/e2e-lifecycle-day-close.mjs',
      'scripts/e2e-lifecycle-walk.mjs',
      'scripts/probe-queue-board-overflow.mjs',
      'scripts/probe-shop-tv.mjs',
      'scripts/_pos-deep-shots.mjs',
      'scripts/_finance-deep-shots.mjs',
      'scripts/_diag-bleed.mjs',
      'scripts/_dead-button-crawl.mjs',
    ],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // Playwright e2e: Node test files whose page.evaluate callbacks run in the browser.
    files: ['e2e/**/*.{js,mjs}', 'playwright.config.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    // Playwright fixtures call `use(value)`; that is not a React hook.
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  {
    files: ['**/src/components/ui/**/*.{js,jsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
      'no-unused-vars': ['error', { varsIgnorePattern: '^React$', argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['**/src/components/NotificationBell.jsx', '**/src/pages/InquiriesPage.jsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
]
