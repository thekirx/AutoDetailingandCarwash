/**
 * D-114: the Attendance register loads a week first; pressing "daily" starts a second load. When the week's answer
 * came back last it replaced the day view, so the screen showed 7 rows while "daily" looked selected (found by the
 * live paid-visit journey on 28 Dec 2026). Only the newest load may change the screen.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it } from 'node:test'
import { createLatestLoadGuard } from '../src/lib/latestLoadGuard.js'

const later = (ms, value) => new Promise((r) => setTimeout(() => r(value), ms))

describe('only the newest load changes the screen (D-114)', () => {
  it('an older load that answers last is ignored', async () => {
    const guard = createLatestLoadGuard()
    const shown = []
    const load = async (period, ms) => {
      const isCurrent = guard.begin()
      const rows = await later(ms, period)
      if (isCurrent()) shown.push(rows)
    }
    await Promise.all([load('weekly', 40), load('daily', 5)])
    assert.deepEqual(shown, ['daily'])
  })

  it('a single load is current until another starts', () => {
    const guard = createLatestLoadGuard()
    const first = guard.begin()
    assert.equal(first(), true)
    const second = guard.begin()
    assert.equal(first(), false)
    assert.equal(second(), true)
  })

  it('cancel makes every load in flight stale (the screen closed)', () => {
    const guard = createLatestLoadGuard()
    const pending = guard.begin()
    guard.cancel()
    assert.equal(pending(), false)
  })

  it('the Attendance register uses the guard before it shows rows and before it clears the spinner', () => {
    const src = fs.readFileSync('src/pages/crew/CrewAttendancePanels.jsx', 'utf8')
    const body = src.slice(src.indexOf('const load = useCallback('), src.indexOf('}, [branchSlug, matrixPeriod'))
    assert.match(body, /const isCurrent = loadGuard(Ref\.current)?\.begin\(\)/)
    assert.ok(body.indexOf('if (!isCurrent()) return') < body.indexOf('setAttendance(attRows)'), 'stale answers stop before the rows change')
    assert.match(body, /finally \{\s*if \(isCurrent\(\)\) setLoading\(false\)/)
  })

  it('Daily Sheet history uses the guard: a range switch never shows the older range\'s sheets', () => {
    const src = fs.readFileSync('src/pages/pos/PosSheetHistory.jsx', 'utf8')
    const body = src.slice(src.indexOf('const load = useCallback('), src.indexOf('}, [branch, status, range.from, range.to])'))
    assert.match(body, /const isCurrent = loadGuard(Ref\.current)?\.begin\(\)/)
    assert.ok(body.indexOf('if (!isCurrent()) return') < body.indexOf('setRows('), 'stale answers stop before the rows change')
    assert.match(body, /finally \{\s*if \(isCurrent\(\)\) setLoading\(false\)/)
  })
})
