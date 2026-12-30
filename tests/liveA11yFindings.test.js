// 25 Dec: the first signed-in page walk on the live Vercel link (real data, 389 pages) found accessibility
// problems the mocked walk could not see, because the mock has no unread alerts, no tickets in the lanes and
// no audit rows. Each test pins one of them. D-084 (label in name), D-085 (database names on Audit), D-086 (contrast).
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { notificationBellLabel } from '../src/lib/a11yLabels.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n')

describe('label in name (WCAG 2.5.3): a control\'s spoken name contains the text people see on it', () => {
  it('the alerts bell says how many are unread, because the badge shows the number', () => {
    assert.equal(notificationBellLabel(0), 'Notifications')
    assert.match(notificationBellLabel(3), /3/)
    assert.match(notificationBellLabel(12), /9\+/)
    assert.match(src('src/components/NotificationBell.jsx'), /aria-label=\{notificationBellLabel\(unread\)\}/)
  })

  it('the side-menu Search and More buttons keep a name that holds their visible text, open or closed', () => {
    const layout = src('src/layouts/OperationsLayout.jsx')
    assert.doesNotMatch(layout, /aria-label=\{moreOpen/)
    assert.match(layout, /aria-label="More modules"/)
    assert.match(layout, /aria-label="Search all… ⌘K"/)
  })

  it('POS service tiles are named by what they show (no shorter aria-label over the text)', () => {
    const pos = src('src/pages/PosPage.jsx')
    assert.doesNotMatch(pos, /aria-label=\{`Add \$\{item\.name\}`\}/)
    assert.match(pos, /<span className="sr-only">Add <\/span>/)
  })

  it('POS size buttons name both the short and the long size ("XL Extra Large")', () => {
    assert.match(src('src/pages/PosPage.jsx'), /aria-label=\{sz\.short && sz\.short !== sz\.label \? `\$\{sz\.short\} \$\{sz\.label\}` : sz\.label\}/)
  })

  it('the POS waiting-ticket picker and the queue / booking cards are named by their own text', () => {
    assert.doesNotMatch(src('src/pages/pos/PosPanels.jsx'), /aria-label=\{`\$\{formatQueueTicket\(booking\)\} ·/)
    assert.doesNotMatch(src('src/pages/OperationsPages.jsx'), /aria-label=\{`Open ticket · \$\{label\}`\}/)
    assert.doesNotMatch(src('src/pages/BookingBoardPage.jsx'), /aria-label=\{`Open booking · \$\{label\}`\}/)
  })

  it('Finance amount buttons say the amount as well as what it is', () => {
    assert.match(src('src/pages/finance/FinanceHomeTab.jsx'), /aria-label=\{`\$\{label\} \$\{formatAccounting\(minor\)\}`\}/)
  })
})

describe('other findings from the live walk', () => {
  it('lane chips do not point aria-controls at a lane that is not drawn when it is empty', () => {
    assert.doesNotMatch(src('src/pages/BookingBoardPage.jsx'), /aria-controls=\{bookingLaneDomId\(col\.id\)\}/)
    assert.doesNotMatch(src('src/pages/OperationsPages.jsx'), /aria-controls=\{`queue-lane-\$\{status\}`\}/)
  })
  it('the CRM loading skeleton has a role, so its label is allowed', () => {
    assert.match(src('src/pages/CrmPage.jsx'), /role="status" aria-busy="true" aria-label="Loading customers"/)
  })
  it('scrollable lane bodies can be reached with the keyboard', () => {
    assert.match(src('src/pages/BookingBoardPage.jsx'), /<div className="floor-lane-body" tabIndex=\{0\}/)
    assert.match(src('src/pages/OperationsPages.jsx'), /<div className="floor-lane-body" tabIndex=\{0\}/)
  })
  it('the small shop links on Branches stay 24 px tall on wide screens', () => {
    assert.match(src('src/pages/BranchesManagePage.jsx'), /inline-flex min-h-11 items-center xl:min-h-6/)
  })
})

describe('contrast and roles found on live data (D-086)', () => {
  const walk = (dir, out = []) => {
    for (const name of readdirSync(join(ROOT, dir))) {
      const p = `${dir}/${name}`
      if (statSync(join(ROOT, p)).isDirectory()) walk(p, out)
      else if (/\.jsx$/.test(name)) out.push(p)
    }
    return out
  }
  const jsx = walk('src')

  it('"No notes" and other empty-state text is not faded below 4.5:1', () => {
    for (const f of jsx) assert.doesNotMatch(src(f), /text-muted-foreground\/(60|70)/, f)
    assert.doesNotMatch(src('src/styles.css').match(/\.bk-ticket-notes-empty \{[^}]*\}/)[0], /opacity/)
  })
  it('status counts on People are not faded', () => {
    assert.doesNotMatch(src('src/pages/PeopleManagePage.jsx'), /ml-1 font-mono opacity-80/)
  })
  it('light-theme status colours are dark enough on their tinted badges (amber 800, emerald 700 or 800, never amber 700 / emerald 600)', () => {
    for (const f of jsx) {
      const t = src(f)
      assert.doesNotMatch(t, /text-amber-700 dark:/, f)
      assert.doesNotMatch(t, /text-emerald-600 dark:/, f)
    }
  })
  it('the customer app alerts badge is white on a dark blue, not on the light accent', () => {
    const css = src('src/styles-customer-app.css')
    assert.match(css.match(/\.capp-inbox-badge \{[^}]*\}/)[0], /background: #052699/)
  })
})

describe('last findings of the local walk on real data (25 Dec)', () => {
  // 31 Dec 2026, owner: the public pages may take changes that are not design (accessibility attributes, a space between
  // words). Nothing visual changes: the brand copy is a grid, the action row is inline-flex, so the spaces are not drawn.
  it('the public queue page has its aria-only fixes (D-088): meter is a group, visible words are in the accessible names', () => {
    const page = src('src/pages/PublicQueuePage.jsx')
    assert.match(page, /<strong>HAKUM<\/strong>\{' '\}/, 'brand link: HAKUM and AUTO CARE are separate words')
    assert.match(page, /lq-meter lq-meter-[^\n]*\n\s*role="group"/, 'the meter has a role so its aria-label is allowed')
    assert.match(page, /Book\{' '\}<span/, 'Book a service: visible words match the label')
    assert.match(page, /Call\{' '\}<span/, 'Call: visible words match the label')
    assert.match(src('src/pages/PublicUtilityPage.jsx'), /className="lq-picker-lanes" role="group" aria-label="Branches"/)
  })
  it('no light-theme orange text on a tinted badge (orange 600 is 3.2:1)', () => {
    for (const f of readdirSync(join(ROOT, 'src/pages'))) if (f.endsWith('.jsx')) assert.doesNotMatch(src(`src/pages/${f}`), /text-orange-600 dark:/, f)
  })
})
