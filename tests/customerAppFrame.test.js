import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')

const APP_PAGES = [
  'src/pages/CustomerAccountPage.jsx',
  'src/pages/CustomerBookPage.jsx',
  'src/pages/CustomerQueuePage.jsx',
  'src/pages/CustomerLoyaltyPage.jsx',
  'src/pages/CustomerReferralPage.jsx',
  'src/pages/CustomerVouchersPage.jsx',
  'src/pages/CustomerBlogPage.jsx',
  'src/pages/CustomerEventsPage.jsx',
  'src/pages/CustomerMorePage.jsx',
]

describe('customer app frame', () => {
  it('every customer screen shares CustomerAppFrame + the 5-tab dock, and is routed', () => {
    for (const file of APP_PAGES) assert.match(read(file), /CustomerAppFrame/, file)
    assert.match(read('src/components/CustomerAppFrame.jsx'), /CustomerAccountDock/)
    assert.match(read('src/components/CustomerAccountDock.jsx'), /getCustomerAccountTabs/)
    const app = read('src/App.jsx')
    for (const path of ['/account/queue', '/account/book', '/account/loyalty', '/account/referral', '/account/vouchers', '/account/more', '/account/blog', '/account/events']) {
      assert.match(app, new RegExp(`path="${path.replace(/\//g, '\\/')}"`), path)
    }
  })

  it('car status progress bar is driven by the portal visit steps (database status)', () => {
    const bar = read('src/components/customer/VisitProgress.jsx')
    assert.match(bar, /role="progressbar"/)
    assert.match(bar, /currentIndex/)
    assert.match(bar, /isComplete/)
    assert.match(read('src/components/customer/ActiveVisitCard.jsx'), /VisitProgress/)
    assert.match(read('src/pages/CustomerAccountPage.jsx'), /maintenanceDue/)
    assert.match(read('server/customerPortal.mjs'), /maintenanceDue/)
    assert.match(read('src/pages/CustomerAccountPage.jsx'), /Book maintenance/)
    // Your car's progress lives on Home (14 Nov round removed "Your cars" from Queue).
    assert.match(read('src/pages/CustomerAccountPage.jsx'), /ActiveVisitCard/)
    assert.match(read('server/customerPortal.mjs'), /buildVisitProgress/)
    assert.match(read('src/styles-customer-app.css'), /\.capp-progress-fill/)
  })

  it('keeps signed-in queue inside the app and polls all branch counts', () => {
    const queue = read('src/pages/CustomerQueuePage.jsx')
    const home = read('src/pages/CustomerAccountPage.jsx')
    const picker = read('src/pages/PublicUtilityPage.jsx')
    const publicBoard = read('src/pages/PublicQueuePage.jsx')
    assert.match(queue, /usePublicQueueCounts/)
    // 17 Nov (Option B): closest branch + "Not your branch? Change" sheet; coming-soon branches tagged.
    assert.doesNotMatch(queue, /Other branches/)
    assert.match(queue, /Not your branch\? Change/)
    assert.match(queue, /mode: 'visible'/)
    assert.match(queue, /Coming soon/)
    assert.match(home, /customerQueuePath/)
    assert.match(picker, /CUSTOMER_QUEUE_PATH/)
    assert.match(publicBoard, /customerQueuePath/)
    assert.match(publicBoard, /!isTv && authLoading/)
    assert.match(read('src/lib/usePublicQueueCounts.js'), /public_queue_counts/)
    assert.match(read('src/lib/usePublicQueueCounts.js'), /PUBLIC_QUEUE_POLL_MS/)
    assert.doesNotMatch(read('src/lib/usePublicQueueCounts.js'), /\.channel\(|\.from\('bookings'\)/)
  })

  it('keeps book, garage, history, review, alerts, and loyalty flows on the same backend', () => {
    const home = read('src/pages/CustomerAccountPage.jsx')
    const book = read('src/pages/CustomerBookPage.jsx')
    const more = read('src/pages/CustomerMorePage.jsx')
    const loyalty = read('src/pages/CustomerLoyaltyPage.jsx')
    assert.match(home, /Past visits/)
    assert.match(home, /submit-review/)
    assert.match(home, /latestReviewableVisit/)
    assert.match(home, /reviewDelayRemainingMs/)
    assert.match(book, /\/api\/public-book/)
    assert.match(book, /filterFloorDetailingServices/)
    assert.doesNotMatch(book, /Sparkles/)
    const publicBook = read('src/pages/PublicUtilityPage.jsx')
    assert.match(publicBook, /filterFloorDetailingServices/)
    assert.match(read('server/publicBook.mjs'), /isBookingBoardService/)
    assert.match(more, /archive-vehicle/)
    assert.match(more, /Booking &amp; queue status updates/)
    assert.match(more, /Mark all read/)
    assert.match(more, /layout="panel"/)
    assert.match(more, /signOut\(\)/)
    assert.match(loyalty, /StampTrack/)
    assert.match(loyalty, /nextMilestone/)
    assert.match(read('server/customerPortal.mjs'), /action === 'submit-review'/)
  })

  it('account routes keep app shell on phones and landing header on desktop web', () => {
    const layout = read('src/layouts/PublicLayout.jsx')
    assert.match(layout, /pathname\.startsWith\('\/account'\)/)
    assert.match(layout, /account-web-header|account-route/)
    assert.match(layout, /public-header/)
  })

  it('account button opens settings and sign out; phones use the hamburger', () => {
    const layout = read('src/layouts/PublicLayout.jsx')
    const css = read('src/styles.css')
    const settings = read('src/components/UserSettingsModal.jsx')
    assert.match(layout, /aria-label=\{`\$\{displayName\}, account menu`\}/) // name starts with the visible text (WCAG 2.5.3)
    assert.match(layout, /UserSettingsModal/)
    assert.match(layout, /aria-haspopup="dialog"/)
    assert.match(layout, /Sign out/)
    assert.match(layout, /openSettings/)
    assert.doesNotMatch(layout, /className="header-auth header-signin" to="\/account"/)
    assert.match(layout, /aria-label=\{open \? 'Close menu' : 'Open menu'\}/)
    assert.match(css, /@media\(max-width:1100px\)[\s\S]*?\.menu-button\{display:grid/)
    assert.match(css, /min-width:44px;min-height:44px/)
    assert.match(css, /\.mobile-nav \.mobile-nav-action/)
    assert.match(settings, /Log out/)
    assert.match(settings, /Session/)
  })

  it('shows the signed-in user name instead of sign in/up links for customers and staff', () => {
    const layout = read('src/layouts/PublicLayout.jsx')
    const css = read('src/styles.css')
    assert.match(layout, /isSignedIn\s*=\s*!loading && Boolean\(user\)/)
    assert.match(layout, /const displayName =[\s\S]*?profile\?\.full_name/)
    assert.match(layout, /<span className="header-auth-label">\{displayName\}<\/span>/)
    assert.match(layout, /audience=\{isOps \? 'ops' : 'customer'\}/)
    assert.match(css, /\.header-auth-label\s*\{[^}]*text-overflow:ellipsis/)
    assert.doesNotMatch(css, /\.bd-cms-card-actions\s*\{[^}]*margin-left:\s*auto/)
  })

  it('notification bell keeps navy ink on paper and a white glyph on the public header', () => {
    const css = read('src/styles-customer-app.css')
    const publicCss = read('src/styles.css')
    assert.match(css, /\.capp-inbox\s*\{[^}]*color:\s*var\(--capp-ink/)
    assert.match(css, /\.capp-inbox-row\s*\{[^}]*color:\s*var\(--capp-ink/)
    assert.doesNotMatch(css, /\.capp-inbox-row\.is-new strong\s*\{[^}]*--capp-on-accent/)
    assert.match(publicCss, /\.public-header \.capp-icon-btn[^}]*color:#fff/)
    assert.match(publicCss, /\.public-header \.capp-inbox-badge[^}]*background:#fff/)
    assert.match(publicCss, /\.public-header \.capp-inbox-badge[^}]*color:#052699/)
  })

  it('ships dark app tokens, desktop pill tab row, landscape dock, safe areas, reduced motion', () => {
    const css = read('src/styles-customer-app.css')
    const tokens = read('src/design-tokens.css')
    assert.match(tokens, /--capp-navy:\s*var\(--color-brand-primary\)/)
    assert.match(tokens, /--capp-ink:\s*var\(--color-surface-cinematic\)/)
    assert.match(css, /--capp-bg:/)
    assert.match(css, /--capp-accent:/)
    assert.match(css, /min-width: 860px/)
    assert.doesNotMatch(css, /width: min\(430px/)
    // Desktop (option C): the tabs become a pill row under the page hero.
    assert.match(css, /Desktop web: editorial[\s\S]*\.capp-dock \{[\s\S]*position: static[\s\S]*order: 1/)
    assert.match(css, /account-web-header/)
    assert.match(css, /orientation: landscape/)
    assert.match(css, /max-height: 520px/)
    assert.match(css, /max-width: 900px/)
    assert.match(css, /repeat\(5,\s*minmax\(0,\s*1fr\)\)/)
    assert.match(css, /prefers-reduced-motion/)
    assert.match(css, /safe-area-inset-top/)
    assert.match(css, /safe-area-inset-bottom/)
  })

  it('uses dual light/dark lockups in the account hero (cropped square brand PNGs)', () => {
    const home = read('src/pages/CustomerAccountPage.jsx')
    const css = read('src/styles-customer-app.css')
    assert.match(home, /hakum-lw-blue\.png/)
    assert.match(home, /hakum-lw-ow\.png/)
    assert.match(home, /capp-brand-logo--light/)
    assert.match(home, /capp-brand-logo--dark/)
    assert.match(css, /\.capp-brand-logo/)
    assert.match(css, /transform:\s*scale\(1\.7\)/)
  })

  it('ships light + dark .capp tokens with contrast-safe button ink', () => {
    const css = read('src/styles-customer-app.css')
    assert.match(css, /\.capp \{[\s\S]*--capp-bg:\s*#f1f1ed/)
    assert.match(css, /html\.dark \.capp \{[\s\S]*--capp-bg:\s*#060c24/)
    assert.match(css, /--capp-btn-ink:/)
    assert.match(css, /--capp-dock-bg:/)
    assert.match(css, /\.capp-btn-fill \{[\s\S]*color:\s*var\(--capp-btn-ink\)/)
  })

  it('keeps Add a car inside the Cars tab; home only links there', () => {
    const home = read('src/pages/CustomerAccountPage.jsx')
    const more = read('src/pages/CustomerMorePage.jsx')
    const cars = read('src/pages/CustomerCarsPage.jsx')
    assert.doesNotMatch(home, /Add a car/)
    assert.match(home, /CUSTOMER_CARS_PATH\}\?add=1/)
    assert.match(cars, /GarageSection/)
    assert.match(cars, /params\.get\('add'\) === '1'/)
    assert.match(more, /tab === 'garage'/)
    assert.match(more, /CUSTOMER_CARS_PATH/)
    assert.match(more, /startAdding/)
    assert.match(more, /Add a car/)
    assert.match(more, /capp-car-photo/)
  })

  it('hides mobile hero icon actions on desktop web (landing header owns the bell there)', () => {
    const home = read('src/pages/CustomerAccountPage.jsx')
    const css = read('src/styles-customer-app.css')
    assert.match(home, /capp-icon-row account-mobile-only/)
    assert.match(css, /min-width: 860px[\s\S]*\.capp \.account-mobile-only \{\s*display:\s*none/)
  })

  it('customer auth uses the dark app variant; ops login keeps the default shell', () => {
    const shell = read('src/components/HakumAuthShell.jsx')
    assert.match(shell, /hakum-auth--app/)
    for (const file of ['src/pages/CustomerSignInPage.jsx', 'src/pages/CustomerSignUpPage.jsx', 'src/pages/CustomerSetPasswordPage.jsx']) {
      assert.match(read(file), /variant="customer"/, file)
    }
    assert.doesNotMatch(read('src/pages/LoginPage.jsx'), /variant="customer"/)
    const css = read('src/styles-customer-app.css')
    assert.match(css, /\.hakum-auth--app/)
    assert.match(css, /max-width: 899px/)
    assert.match(shell, /styles-customer-app\.css/)
    assert.match(read('src/components/CustomerAppFrame.jsx'), /styles-customer-app\.css/)
  })

  it('home book is detailing-only, queue is opt-in by branch, ratings and stamps follow the visit', () => {
    const home = read('src/pages/CustomerAccountPage.jsx')
    const book = read('src/pages/CustomerBookPage.jsx')
    const portal = read('server/customerPortal.mjs')
    const bar = read('src/components/customer/VisitProgress.jsx')
    assert.match(book, /filterFloorDetailingServices/)
    assert.match(book, /Pick a service/)
    assert.match(book, /groupBookingFamilies/)
    assert.doesNotMatch(book, /Sparkles/)
    // 17 Nov: the live queue section left Home; the Queue tab owns branch + counts.
    assert.doesNotMatch(home, /capp-home-queue/)
    assert.match(home, /Rate visit/)
    assert.match(home, /buildThumbReview/)
    assert.match(home, /Thumbs up/)
    assert.match(home, /BranchWeather/)
    assert.match(read('src/pages/CustomerLoyaltyPage.jsx'), /StampTrack/)
    assert.doesNotMatch(home, /capp-quick/)
    assert.match(portal, /buildVisitProgress\(row\.status, kind\)/)
    assert.match(bar, /step\.label/)
    assert.match(read('vercel.json'), /api\.open-meteo\.com/)
  })
})
