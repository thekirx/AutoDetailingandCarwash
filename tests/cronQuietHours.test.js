/**
 * Every daily customer job must run outside quiet hours (D-098).
 *
 * The jobs skip themselves inside quiet hours. The birthday job was scheduled at 16:05 UTC = 00:05 Manila, inside
 * the shop's 22:00–07:00 window, so every run ended "skipped: quiet_hours" and December's 75 birthdays got no greeting
 * and no gift. This checks each Vercel cron against the app's own quiet-hours rule, with the window the shop uses
 * (and the widest sensible one), on every day of a year, so a schedule can never again land inside it.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isWithinQuietHours } from '../src/lib/notificationConfig.js'

const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
const QUIET = [
  { quiet_hours_enabled: true, quiet_hours_start: '22:00', quiet_hours_end: '07:00' },
  { quiet_hours_enabled: true, quiet_hours_start: '21:00', quiet_hours_end: '08:00' },
]
const QUIET_AWARE = ['birthday-greetings', 'maintenance-reminders', 'booking-reminders', 'points-shop-expiry']

/** Minute + hour of a daily "m h * * *" schedule, in UTC. */
function dailyUtc(schedule) {
  const [m, h, dom, mon, dow] = schedule.trim().split(/\s+/)
  assert.ok(/^\d+$/.test(m) && /^\d+$/.test(h) && dom === '*' && mon === '*' && dow === '*', `daily schedule expected: ${schedule}`)
  return { hour: Number(h), minute: Number(m) }
}

test('the customer jobs are all scheduled', () => {
  const ops = vercel.crons.map((c) => new URL(c.path, 'https://x').searchParams.get('operation'))
  for (const op of QUIET_AWARE) assert.ok(ops.includes(op), `${op} has a cron`)
})

test('no customer job runs inside quiet hours, on any day of the year', () => {
  for (const cron of vercel.crons) {
    const op = new URL(cron.path, 'https://x').searchParams.get('operation')
    if (!QUIET_AWARE.includes(op)) continue
    const { hour, minute } = dailyUtc(cron.schedule)
    for (let day = 0; day < 366; day += 1) {
      const at = new Date(Date.UTC(2026, 0, 1 + day, hour, minute))
      for (const config of QUIET) {
        assert.equal(
          isWithinQuietHours(config, at),
          false,
          `${op} at ${cron.schedule} UTC runs inside quiet hours ${config.quiet_hours_start}–${config.quiet_hours_end} Manila (${at.toISOString()})`,
        )
      }
    }
  }
})

test('the detector can fail: 00:05 Manila is inside quiet hours', () => {
  assert.equal(isWithinQuietHours(QUIET[0], new Date(Date.UTC(2026, 11, 1, 16, 5))), true)
})
