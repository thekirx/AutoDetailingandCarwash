import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DETAILING_FLOOR_LIVE_STATUSES,
  WASH_FLOOR_LIVE_STATUSES,
  floorLaneLabel,
  mergeTimelineFailedQa,
  splitFloorBoardLanes,
} from '../src/lib/floorBoardLanes.js'

import { groupVisitTickets } from '../src/queue/queueLogic.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

describe('floor board lanes by family', () => {
  it('names wash lanes as Services & Packages statuses', () => {
    assert.equal(floorLaneLabel('waiting', 'wash'), 'Waiting')
    assert.equal(floorLaneLabel('in_progress', 'wash'), 'In Progress')
    assert.equal(floorLaneLabel('final_checking', 'wash'), 'Final Checking')
    assert.equal(floorLaneLabel('for_payment', 'wash'), 'For Payment')
    assert.equal(floorLaneLabel('completed', 'wash'), 'Completed')
    assert.equal(floorLaneLabel('cancelled', 'wash'), 'Cancelled')
    assert.equal(floorLaneLabel('redo', 'wash'), 'Services Failed QA')
  })

  it('names detailing lanes with the detailing pipeline labels', () => {
    assert.equal(floorLaneLabel('confirmed', 'detailing'), 'Assign to branch')
    assert.equal(floorLaneLabel('waiting', 'detailing'), 'Vehicle intake')
    assert.equal(floorLaneLabel('in_progress', 'detailing'), 'In progress')
    assert.equal(floorLaneLabel('final_checking', 'detailing'), 'Final checking')
    assert.equal(floorLaneLabel('for_releasing', 'detailing'), 'For releasing')
    assert.equal(floorLaneLabel('completed', 'detailing'), 'Completed')
    assert.equal(floorLaneLabel('cancelled', 'detailing'), 'Cancelled')
    assert.equal(floorLaneLabel('redo', 'detailing'), 'Detailing Failed QA')
  })

  it('splits live and timeline counts into services/packages vs detailing', () => {
    const activeQueue = [
      { booking_id: 'w1', status: 'waiting', service_pay_category: 'wash' },
      { booking_id: 'p1', status: 'in_progress', service_pay_category: 'package' },
      { booking_id: 'd1', status: 'waiting', service_pay_category: 'detailing' },
      { booking_id: 'd2', status: 'confirmed', service_pay_category: 'detailing' },
      { booking_id: 'd3', status: 'final_checking', service_pay_category: 'detailing' },
    ]
    const periodJobs = [
      { booking_id: 'wc', status: 'completed', service_pay_category: 'general' },
      { booking_id: 'dc', status: 'completed', service_pay_category: 'detailing' },
      { booking_id: 'dx', status: 'cancelled', service_pay_category: 'detailing' },
    ]

    const split = splitFloorBoardLanes({ activeQueue, periodJobs })

    assert.deepEqual(WASH_FLOOR_LIVE_STATUSES, [
      'waiting',
      'in_progress',
      'final_checking',
      'redo',
      'for_payment',
    ])
    assert.ok(DETAILING_FLOOR_LIVE_STATUSES.includes('confirmed'))
    assert.equal(split.wash.waiting, 1)
    assert.equal(split.wash.in_progress, 1)
    assert.equal(split.wash.final_checking, 0)
    assert.equal(split.wash.completed, 1)
    assert.equal(split.wash.cancelled, 0)
    assert.equal(split.detailing.confirmed, 1)
    assert.equal(split.detailing.waiting, 1)
    assert.equal(split.detailing.final_checking, 1)
    assert.equal(split.detailing.completed, 1)
    assert.equal(split.detailing.cancelled, 1)
  })

  it('counts live wash cars like the Queue, and lists every Detailing and History service', () => {
    const rows = [
      { booking_id: 'a1', visit_group_id: 'v1', status: 'waiting', service_pay_category: 'wash' },
      { booking_id: 'a2', visit_group_id: 'v1', status: 'waiting', service_pay_category: 'addon' },
      { booking_id: 'b1', status: 'waiting', service_pay_category: 'package' },
      { booking_id: 'd1', visit_group_id: 'v2', status: 'waiting', service_pay_category: 'detailing' },
      { booking_id: 'd2', visit_group_id: 'v2', status: 'waiting', service_pay_category: 'detailing' },
    ]
    const periodJobs = Array.from({ length: 55 }, (_, i) => ({ booking_id: `c${i}`, status: 'completed', service_pay_category: 'wash' }))
    const split = splitFloorBoardLanes({ activeQueue: rows, periodJobs })
    const queueCards = groupVisitTickets(rows.filter((r) => r.service_pay_category !== 'detailing'))
    assert.equal(split.wash.waiting, queueCards.length)
    assert.equal(split.wash.waiting, 2)
    assert.equal(split.wash.total, 2)
    assert.equal(split.detailing.waiting, 2)
    assert.equal(split.wash.completed, 55)
    const api = readFileSync(join(root, 'src/queue/queueApi.js'), 'utf8')
    assert.match(api, /periodJobs: \[\.\.\.completedJobs, \.\.\.cancelledJobs\]/, 'totals use every job, not the short list')
  })

  it('Floor Board UI is Services & Packages only, with a Failed QA section', () => {
    const board = readFileSync(join(root, 'src/pages/SuperAdminFloorBoard.jsx'), 'utf8')
    const api = readFileSync(join(root, 'src/queue/queueApi.js'), 'utf8')
    const labels = readFileSync(join(root, 'src/lib/floorBoardLanes.js'), 'utf8')
    assert.match(board, /Services & Packages/)
    assert.match(board, /laneCountsByFamily/)
    assert.match(board, /Floor Insight/)
    assert.match(board, /floorLaneLabel/)
    assert.match(board, /LaneStrip family="wash"/)
    assert.match(board, /LaneStrip family="detailing"/)
    assert.doesNotMatch(board, /Detailing operations/)
    // Client revision: Final Checking and Services Failed QA both render as lanes.
    assert.match(board, /Services Failed QA/)
    assert.match(board, /failedQaJobs/)
    assert.match(api, /failedQaJobs/)
    // The lane data layer still knows both families — only the board view narrowed.
    assert.match(labels, /detailingBoardStatusLabel/)
    assert.match(labels, /Services & Packages/)
    assert.match(labels, /Detailing Services/)
    assert.equal(floorLaneLabel('confirmed', 'detailing'), 'Assign to branch')
    assert.equal(floorLaneLabel('waiting', 'detailing'), 'Vehicle intake')
    assert.match(api, /family:\s*['"]detailing['"]/)
    assert.match(api, /laneCountsByFamily/)
    assert.match(api, /mergeTimelineFailedQa/)
    assert.match(api, /finishedForAverage/)
    assert.doesNotMatch(board, /\bticket\$\{count === 1/)
    assert.match(board, /visit\$\{/)
    assert.match(board, /service\$\{/)
    const detailingBoard = readFileSync(join(root, 'src/pages/BookingBoardPage.jsx'), 'utf8')
    assert.match(detailingBoard, /setAllVisitGroupCounts/, 'multi-service visit count keeps non-detailing sibling lines')
  })

  it('counts failed QA after the ticket has moved to payment, once per visit', () => {
    const lanes = splitFloorBoardLanes({
      activeQueue: [
        { booking_id: 'pay', visit_group_id: 'v1', status: 'for_payment', redo_at: '2026-09-28T02:00:00.000Z', service_pay_category: 'wash' },
      ],
      periodJobs: [],
    })
    const merged = mergeTimelineFailedQa(lanes, {
      activeQueue: [
        { booking_id: 'pay', visit_group_id: 'v1', status: 'for_payment', redo_at: '2026-09-28T02:00:00.000Z', service_pay_category: 'wash' },
      ],
      failedQaJobs: [
        { booking_id: 'pay', visit_group_id: 'v1', status: 'for_payment', redo_at: '2026-09-28T02:00:00.000Z', service_pay_category: 'wash' },
        { booking_id: 'line', visit_group_id: 'v1', status: 'completed', redo_at: '2026-09-28T02:00:00.000Z', service_pay_category: 'package' },
        { booking_id: 'detail', status: 'completed', redo_at: '2026-09-28T03:00:00.000Z', service_pay_category: 'detailing' },
      ],
    })
    assert.equal(merged.wash.redo, 1)
    assert.equal(merged.detailing.redo, 1)
  })
})
