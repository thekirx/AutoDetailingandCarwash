import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ATTENDANCE_ROLE_OPTIONS, normalizeAttendanceRoles } from '../src/lib/attendanceRoles.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const advances = readFileSync(join(root, 'src/pages/MyCashAdvancesPage.jsx'), 'utf8').replace(/\r\n/g, '\n')

describe('D-142: every role with a time clock can be put on the Register', () => {
  it('offers Detailer and Video editor next to the other roles', () => {
    const values = ATTENDANCE_ROLE_OPTIONS.map((option) => option.value)
    assert.ok(values.includes('detailer'), 'Detailer cannot be chosen, so detailers never reach the Register')
    assert.ok(values.includes('video_editor'), 'Video editor cannot be chosen')
    const labels = Object.fromEntries(ATTENDANCE_ROLE_OPTIONS.map((option) => [option.value, option.label]))
    assert.equal(labels.detailer, 'Detailer')
    assert.equal(labels.video_editor, 'Video editor')
  })

  it('keeps a saved list that includes them instead of dropping them', () => {
    assert.deepEqual(normalizeAttendanceRoles(['staff', 'detailer', 'video_editor']), ['staff', 'detailer', 'video_editor'])
  })
})

describe('D-141: the advances branch filter lists the real branches', () => {
  it('builds its options from the loaded branch list, not a fixed pair', () => {
    const at = advances.indexOf('aria-label="Filter by branch"')
    assert.ok(at > -1, 'the branch filter is gone')
    const select = advances.slice(at, advances.indexOf('</select>', at))
    assert.doesNotMatch(select, /<option value="bacoor">/, 'Bacoor is still hard-coded')
    assert.doesNotMatch(select, /<option value="batangas">/, 'Batangas is still hard-coded')
    assert.match(select, /branches\.map\(/, 'the options do not come from the branch list')
  })
})
