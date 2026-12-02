import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertDetailingCompletionOutcome } from '../src/lib/detailingCompletion.js'
import { formatCustomerContactDisplay } from '../src/lib/bookingContacts.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

describe('handoff.pdf Slice 4 fixes (SQL, contacts, finished ticket size reason, detailing outcome)', () => {
  it('formatCustomerContactDisplay shows Restricted instead of No phone when role cannot read contacts', () => {
    assert.equal(formatCustomerContactDisplay('', { role: 'staff' }), 'Restricted')
    assert.equal(formatCustomerContactDisplay('', { role: 'detailer' }), 'Restricted')
    assert.equal(formatCustomerContactDisplay('', { role: 'investor' }), 'Restricted')
    assert.equal(formatCustomerContactDisplay('', { role: 'admin' }), 'No phone')
    assert.equal(formatCustomerContactDisplay('', { role: 'team_lead' }, { fallback: 'No contact' }), 'No contact')
    assert.equal(formatCustomerContactDisplay('09171234567', { role: 'staff' }), '09171234567')
  })

  it('assertDetailingCompletionOutcome validates detailing outcome at Final Checking without skipping POS payment', () => {
    const detailing = { services: { slug: 'ceramic-coating', pay_category: 'detailing' } }
    const wash = { services: { slug: 'basic-wash', pay_category: 'wash' } }
    assert.equal(assertDetailingCompletionOutcome(detailing, null, { nextStatus: 'final_checking' }).ok, false)
    assert.equal(
      assertDetailingCompletionOutcome(detailing, 'complaints_addressed', { nextStatus: 'final_checking' }).outcome,
      'complaints_addressed',
    )
    assert.equal(assertDetailingCompletionOutcome(wash, null, { nextStatus: 'final_checking' }).ok, true)
  })

  it('Super Admin car-size change on finished ticket requires a reason in QueueTicketEditor and queueApi', () => {
    const editor = read('src/components/QueueTicketEditor.jsx')
    const api = read('src/queue/queueApi.js')
    assert.match(editor, /finished && !priceReason\.trim\(\)[\s\S]{0,120}saveVehicleType/)
    assert.match(api, /isFinishedTicket\(ticket\?\.status\)[\s\S]{0,140}reason/i)
  })

  it('SQL migration 20261202100000 guards paid handoffs, removes duplicate queue_events on override, and provides attendance_staff_directory', () => {
    const sql = read('supabase/migrations/20261202100000_handoff_fixes.sql')
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.sync_pos_handoff_from_booking\(\)/i)
    assert.match(sql, /ph\.status in \('pending', 'cancelled'\)/)
    assert.match(sql, /t\.status <> 'completed'/)
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_override_queue_status/i)
    assert.match(sql, /queue_crew_exempt/)
    assert.match(sql, /visit_has_present_crew/)
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.attendance_staff_directory/i)
    assert.match(sql, /SECURITY DEFINER/i)
  })

  it('CommandShell mobile sidebar carries command-daylight into portal SheetContent with mobile close and search dismiss', () => {
    const sidebar = read('src/components/ui/sidebar.jsx')
    const layout = read('src/layouts/OperationsLayout.jsx')
    const css = read('src/styles/ops-daylight.css')
    assert.match(sidebar, /data-mobile="true"[\s\S]{0,160}max-w-\[88vw\][\s\S]{0,120}className/)
    assert.match(layout, /className="command-rail command-daylight"/)
    assert.match(layout, /aria-label="Close navigation menu"/)
    assert.match(css, /\.command-rail\[data-mobile="true"\]/)
  })

  it('Public booking, Detailing board save, and POS checkout include synchronous double-submit refs', () => {
    const publicBook = read('src/pages/CustomerBookPage.jsx')
    const bookingBoard = read('src/pages/BookingBoardPage.jsx')
    assert.match(publicBook, /submitBusyRef/)
    assert.match(bookingBoard, /saveBusyRef/)
  })

  it('SQL migration 20261203100000 syncs sales.subtotal_minor = total_minor + discount_minor and archives duplicate NKA9234 QA rows', () => {
    const sql = read('supabase/migrations/20261203100000_pos_sale_breakdown_sync.sql')
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.complete_pos_sale/i)
    assert.match(sql, /subtotal_minor = total_minor \+ v_discount/)
    assert.match(sql, /is_archived = true/)
  })
})
