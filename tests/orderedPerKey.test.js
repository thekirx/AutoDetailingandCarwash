/**
 * D-115: the car wash queue tells the customer in the background (D-042), so the Team Lead never waits. Two quick
 * taps on one car (Start, then Final check) raced: the live paid visit on 28 Dec logged "final inspection" one
 * second before "getting some attention". One car's notices must go out in the order they were tapped, while
 * different cars still go out side by side and the Team Lead still never waits.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it } from 'node:test'
import { createOrderedPerKey } from '../src/lib/orderedPerKey.js'

const later = (ms) => new Promise((r) => setTimeout(r, ms))

describe('one car\'s notices go out in tap order (D-115)', () => {
  it('a slow first send finishes before the second starts, for the same car', async () => {
    const queue = createOrderedPerKey()
    const log = []
    const send = (status, ms) => async () => { log.push(`start ${status}`); await later(ms); log.push(`done ${status}`) }
    await Promise.all([queue.run('car-1', send('in_progress', 40)), queue.run('car-1', send('final_checking', 5))])
    assert.deepEqual(log, ['start in_progress', 'done in_progress', 'start final_checking', 'done final_checking'])
  })

  it('different cars do not wait on each other', async () => {
    const queue = createOrderedPerKey()
    const log = []
    const send = (car, ms) => async () => { await later(ms); log.push(car) }
    await Promise.all([queue.run('car-1', send('car-1', 40)), queue.run('car-2', send('car-2', 5))])
    assert.deepEqual(log, ['car-2', 'car-1'])
  })

  it('a failed send does not stop the next one for that car', async () => {
    const queue = createOrderedPerKey()
    const first = queue.run('car-1', async () => { throw new Error('BusyBee down') })
    const second = queue.run('car-1', async () => 'sent')
    await assert.rejects(first, /BusyBee down/)
    assert.equal(await second, 'sent')
  })

  it('forgets a car once its last send is done', async () => {
    const queue = createOrderedPerKey()
    await queue.run('car-1', async () => 'ok')
    await later(0)
    assert.equal(queue.size(), 0)
  })

  it('the queue sends its background notices through the ordered queue', () => {
    const src = fs.readFileSync('src/queue/queueApi.js', 'utf8')
    const body = src.slice(src.indexOf('function notifyInBackground('), src.indexOf('async function notifyBookingClient('))
    assert.match(body, /notifyOrder\.run\(bookingId, \(\) => notifyBookingClient\(bookingId, status\)\)/)
  })
})
