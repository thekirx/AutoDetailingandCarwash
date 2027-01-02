import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCommit, versionPayload } from './scripts/buildStamp.mjs'
import { handleProvisionRequest } from './server/provisionCustomer.mjs'
import { handleProvisionStaffRequest, handleUpdateStaffRequest } from './server/provisionStaff.mjs'
import { handleCustomerPortalRequest } from './server/customerPortal.mjs'
import { handlePublicBookRequest } from './server/publicBook.mjs'
import { handlePublicInquiryRequest } from './server/publicInquiry.mjs'
import { handleBookingStatusRequest } from './server/bookingStatus.mjs'
import { handleMaintenanceSchedulesRequest } from './server/maintenanceSchedulesApi.mjs'
import { handlePushSubscribeRequest, handleSendPushRequest } from './server/pushApi.mjs'
import { handleBusybeeRequest } from './server/busybeeApi.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
const BUILD_VERSION = `${Date.now().toString(36)}`
const BUILD_COMMIT = buildCommit()

function versionManifestPlugin() {
  const payload = () => versionPayload({ version: BUILD_VERSION, commit: BUILD_COMMIT })
  return {
    name: 'hakum-version-manifest',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.end(payload())
      })
    },
    writeBundle(options) {
      const outDir = options?.dir || path.join(root, 'dist')
      mkdirSync(outDir, { recursive: true })
      writeFileSync(path.join(outDir, 'version.json'), payload(), 'utf8')
    },
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(raw ? JSON.parse(raw) : {})
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

function apiHelpers(server, req) {
  const env = loadEnv(server.config.mode, root, '')
  for (const [k, v] of Object.entries(env)) {
    if (!process.env[k]) process.env[k] = v
  }
  const origin = req.headers.origin || `http://localhost:${server.config.server.port || 5173}`
  return {
    siteOrigin: origin,
    getBody: () => readBody(req),
    getAccessToken: () => {
      const header = req.headers.authorization || req.headers.Authorization || ''
      return typeof header === 'string' && header.toLowerCase().startsWith('bearer ')
        ? header.slice(7).trim()
        : null
    },
  }
}

function attachHakumApis(server) {
  const env = loadEnv(server.config.mode, root, '')
  for (const [k, v] of Object.entries(env)) {
    if (!process.env[k]) process.env[k] = v
  }

  const mount = (pathName, handler) => {
    server.middlewares.use(pathName, (req, res) => handler(req, res, apiHelpers(server, req)))
  }

  mount('/api/points-shop', async (req, res) => {
    const { handlePointsShopRequest } = await import('./server/pointsShop.mjs')
    return handlePointsShopRequest(req, res)
  })
  mount('/api/provision-customer', handleProvisionRequest)
  mount('/api/provision-staff', handleProvisionStaffRequest)
  mount('/api/update-staff', handleUpdateStaffRequest)
  mount('/api/staff', async (req, res) => {
    const { default: staffGateway } = await import('./api/staff.js')
    return staffGateway(req, res)
  })
  mount('/api/customer', async (req, res) => {
    const { default: customerGateway } = await import('./api/customer.js')
    return customerGateway(req, res)
  })
  mount('/api/ip-location', async (req, res) => {
    const { handleIpLocationRequest } = await import('./server/ipLocationApi.mjs')
    return handleIpLocationRequest(req, res)
  })
  mount('/api/customer-portal', handleCustomerPortalRequest)
  mount('/api/vehicle-transfer', async (req, res) => {
    const { handleVehicleTransferRequest } = await import('./server/vehicleTransferApi.mjs')
    return handleVehicleTransferRequest(req, res)
  })
  mount('/api/customer-signup', async (req, res, helpers) => {
    const { handleCustomerSignupRequest } = await import('./server/customerSignup.mjs')
    return handleCustomerSignupRequest(req, res, helpers)
  })
  mount('/api/referral', async (req, res) => {
    const { handleReferralRequest } = await import('./server/referral.mjs')
    return handleReferralRequest(req, res)
  })
  mount('/api/customer-auth-lookup', async (req, res, helpers) => {
    const { handleCustomerAuthLookupRequest } = await import('./server/customerAuthLookup.mjs')
    return handleCustomerAuthLookupRequest(req, res, helpers)
  })
  mount('/api/customer-history', async (req, res) => {
    const { handleCustomerHistoryRequest } = await import('./server/customerHistoryApi.mjs')
    return handleCustomerHistoryRequest(req, res)
  })
  mount('/api/public-book', (req, res) => handlePublicBookRequest(req, res))
  mount('/api/referral-program', async (req, res) => {
    const { handleReferralProgramRequest } = await import('./server/referralProgram.mjs')
    return handleReferralProgramRequest(req, res)
  })
  mount('/api/referral-staff', async (req, res) => {
    const { handleReferralStaffRequest } = await import('./server/referralStaff.mjs')
    return handleReferralStaffRequest(req, res)
  })
  mount('/api/accessory-points', async (req, res) => {
    const { handleAccessoryPointsRequest } = await import('./server/accessoryPoints.mjs')
    return handleAccessoryPointsRequest(req, res)
  })
  mount('/api/public-inquiry', (req, res) => handlePublicInquiryRequest(req, res))
  mount('/api/plate-lookup', async (req, res) => {
    const { handlePublicPlateLookup } = await import('./server/publicPlateLookup.mjs')
    return handlePublicPlateLookup(req, res)
  })
  mount('/api/booking-status', (req, res) => handleBookingStatusRequest(req, res))
  mount('/api/maintenance-schedules', (req, res) => handleMaintenanceSchedulesRequest(req, res))
  mount('/api/push-subscribe', (req, res) => handlePushSubscribeRequest(req, res))
  mount('/api/send-push', (req, res) => handleSendPushRequest(req, res))
  mount('/api/notify-booking', async (req, res) => {
    const { handleNotifyBookingRequest } = await import('./server/notifyBookingApi.mjs')
    return handleNotifyBookingRequest(req, res)
  })
  mount('/api/notify-ops-form', async (req, res) => {
    const { handleNotifyOpsFormRequest } = await import('./server/notifyOpsFormApi.mjs')
    return handleNotifyOpsFormRequest(req, res)
  })
  mount('/api/notify-planner', async (req, res) => {
    const { handleNotifyPlannerRequest } = await import('./server/notifyPlannerApi.mjs')
    return handleNotifyPlannerRequest(req, res)
  })
  mount('/api/notify-pos', async (req, res) => {
    const { handleNotifyPosRequest } = await import('./server/notifyPosApi.mjs')
    return handleNotifyPosRequest(req, res)
  })
  mount('/api/pos-announce', async (req, res) => {
    const { handlePosAnnounceRequest } = await import('./server/posAnnounceApi.mjs')
    return handlePosAnnounceRequest(req, res)
  })
  mount('/api/notify-ops-event', async (req, res) => {
    const { handleNotifyOpsEventRequest } = await import('./server/notifyOpsEventApi.mjs')
    return handleNotifyOpsEventRequest(req, res)
  })
  mount('/api/lifecycle-sms', async (req, res) => {
    const { handleLifecycleSmsRequest } = await import('./server/lifecycleSmsApi.mjs')
    return handleLifecycleSmsRequest(req, res)
  })
  mount('/api/busybee', (req, res) => handleBusybeeRequest(req, res))
  mount('/api/notification-settings', async (req, res) => {
    const { handleNotificationSettingsRequest } = await import('./server/notificationSettingsApi.mjs')
    return handleNotificationSettingsRequest(req, res)
  })
  mount('/api/notification-config', async (req, res) => {
    const { handleNotificationConfigRequest } = await import('./server/notificationConfigApi.mjs')
    return handleNotificationConfigRequest(req, res)
  })
  mount('/api/notifications', async (req, res) => {
    const { default: notificationsGateway } = await import('./api/notifications.js')
    return notificationsGateway(req, res)
  })
  mount('/api/push-devices', async (req, res) => {
    const { handlePushDevicesRequest } = await import('./server/pushDevicesApi.mjs')
    return handlePushDevicesRequest(req, res)
  })
  mount('/api/notification-broadcast', async (req, res) => {
    const { handleNotificationBroadcastRequest } = await import('./server/notificationBroadcastApi.mjs')
    return handleNotificationBroadcastRequest(req, res)
  })
  mount('/api/notification-broadcast-kinds', async (req, res) => {
    const { handleNotificationBroadcastKindsRequest } = await import('./server/notificationBroadcastKindsApi.mjs')
    return handleNotificationBroadcastKindsRequest(req, res)
  })
  mount('/api/notification-templates', async (req, res) => {
    const { handleNotificationTemplatesRequest } = await import('./server/notificationTemplatesApi.mjs')
    return handleNotificationTemplatesRequest(req, res)
  })
  mount('/api/birthday-greetings', async (req, res) => {
    const { handleBirthdayGreetingsRequest } = await import('./server/birthdayGreetingsApi.mjs')
    return handleBirthdayGreetingsRequest(req, res)
  })
  mount('/api/finance', async (req, res) => {
    const { default: financeGateway } = await import('./api/finance.js')
    return financeGateway(req, res)
  })
  mount('/api/send-finance-quote', async (req, res, helpers) => {
    const { handleFinanceQuoteRequest } = await import('./server/sendFinanceQuote.mjs')
    return handleFinanceQuoteRequest(req, res, helpers)
  })
  mount('/api/data-center', async (req, res) => {
    const { handleDataCenterRequest } = await import('./server/dataCenter.mjs')
    return handleDataCenterRequest(req, res)
  })
  mount('/api/demo-login', async (req, res) => {
    const { handleDemoLoginRequest } = await import('./server/demoLoginApi.mjs')
    return handleDemoLoginRequest(req, res, { localDev: server.config.mode === 'development' })
  })
}

function provisionApiPlugin() {
  return {
    name: 'hakum-provision-apis',
    // Dev (`npm run dev`) and preview (`vite preview` / :4173) both need /api/* —
    // without this, customer-auth-lookup 404s on preview and demo email sign-in fails.
    configureServer(server) {
      attachHakumApis(server)
    },
    configurePreviewServer(server) {
      attachHakumApis(server)
    },
  }
}

export default defineConfig({
  define: {
    __APP_BUILD_VERSION__: JSON.stringify(BUILD_VERSION),
  },
  plugins: [
    react(),
    tailwindcss(),
    provisionApiPlugin(),
    versionManifestPlugin(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'favicon.png', 'apple-touch-icon.png', 'og-image.png', 'manifest.webmanifest'],
      manifest: false,
      workbox: {
        importScripts: ['/push-sw.js'],
        cleanupOutdatedCaches: true,
        navigateFallback: null,
        // Missing hashed assets must 404, not fall back to index.html (MIME text/html breaks modules).
        navigateFallbackDenylist: [/^\/api\//, /^\/assets\//],
        // Precache the app itself only. Photos (about 14 MB) are cached as they are viewed (D-101):
        // precaching them made every first visit and every deploy download 21 MB before the
        // service worker was ready, which also delayed push opt-in.
        globPatterns: ['**/*.{js,css,html,ico,svg,woff2}'],
        // Scroll-sequence frames are fetched on demand by the PPF section —
        // precaching ~220 of them would balloon the install payload.
        globIgnores: ['**/ppf-frames/**', '**/version.json'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'hakum-navigation',
              networkTimeoutSeconds: 3,
              expiration: {
                maxEntries: 24,
                maxAgeSeconds: 24 * 60 * 60,
              },
              precacheFallback: { fallbackURL: '/index.html' },
            },
          },
          {
            urlPattern: ({ request, url }) => request.destination === 'image' && url.origin === self.location.origin,
            handler: 'CacheFirst',
            options: {
              cacheName: 'hakum-images',
              expiration: {
                maxEntries: 300,
                maxAgeSeconds: 30 * 24 * 60 * 60,
              },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname === '/version.json' || url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
        ],
      },
      injectRegister: null,
      devOptions: {
        // Keep Workbox navigation caching off in `vite dev` so localhost never sticks on stale HTML/chunks
        enabled: false,
        type: 'classic',
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(root, './src'),
    },
  },
  server: {
    // E2E scripts write evidence while driving the dev page; watching it full-reloads mid-check.
    watch: { ignored: ['**/e2e-evidence/**', '**/graphify-out/**', '**/test-results/**', '**/docs/**', '**/audit/**'] },
  },
  build: {
    rollupOptions: {
      output: {
        // ponytail: split heavy vendors so main chunk stays under Vite's 500kb warn when possible
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          // Exact package names: a loose "/react/" also caught @base-ui/react and put it in every page's start-up.
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react-vendor'
          if (/[\\/]node_modules[\\/]@(base-ui|floating-ui)[\\/]/.test(id)) return 'base-ui'
          if (id.includes('react-router')) return 'router'
          if (id.includes('@radix-ui') || id.includes('cmdk') || id.includes('sonner')) return 'ui-vendor'
          // Tiny helpers every page uses. Left unassigned, clsx landed in "charts", so every page downloaded
          // the whole charts library (~109 KB compressed) for it (K08, 24 Dec; tests/entryChunkBudget.test.js).
          if (/[\\/]node_modules[\\/](clsx|tailwind-merge|class-variance-authority)[\\/]/.test(id)) return 'ui-vendor'
          if (id.includes('papaparse')) return 'csv'
          if (id.includes('@supabase')) return 'supabase'
          if (id.includes('recharts') || id.includes('d3-')) return 'charts'
          if (id.includes('three') || id.includes('@react-three')) return 'three'
          if (id.includes('react-big-calendar') || id.includes('date-fns')) return 'calendar'
          if (id.includes('leaflet')) return 'maps'
          if (id.includes('lucide-react')) return 'icons'
        },
      },
    },
  },
})
