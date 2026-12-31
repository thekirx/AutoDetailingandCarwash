// The notification inbox: what it asks the database for, and how it sorts rows for the bell and the history page.
// D-128: the bell used to ask for the newest rows with no user filter. The Owner may read every user's rows, so the
// Owner's bell filled with other people's alerts and its unread badge could never be cleared.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchInbox,
  markNotificationRead,
  markNotificationUnread,
  markAllNotificationsRead,
  deleteNotification,
  clearReadNotifications,
  filterInbox,
  inboxCounts,
  groupInboxByDay,
  countUnread,
  relativeTime,
} from '../src/lib/notificationInbox.js'

/** A stand-in for the Supabase client that records each call and resolves with the answer given. */
function fakeClient(answer = { data: [], error: null }) {
  const calls = []
  const chain = (table) => {
    const step = { table, ops: [] }
    calls.push(step)
    const api = new Proxy(
      {},
      {
        get(_t, name) {
          if (name === 'then') return (res) => Promise.resolve(answer).then(res)
          return (...args) => {
            step.ops.push([name, ...args])
            return api
          }
        },
      },
    )
    return api
  }
  return { calls, client: { from: chain } }
}
const ops = (c) => c.calls[0].ops.map((o) => o.map(String).join(':'))

describe('fetchInbox', () => {
  it('asks only for the signed-in person\'s own rows, newest first (D-128)', async () => {
    const f = fakeClient({ data: [{ id: 'a' }], error: null })
    const rows = await fetchInbox(f.client, 'user-1', { limit: 12 })
    assert.equal(f.calls[0].table, 'user_notifications')
    assert.ok(ops(f).includes('eq:user_id:user-1'), 'filters by user_id')
    assert.ok(ops(f).some((o) => o.startsWith('order:created_at')), 'newest first')
    assert.ok(ops(f).includes('limit:12'))
    assert.deepEqual(rows, [{ id: 'a' }])
  })

  it('loads the next page from before the oldest row already shown', async () => {
    const f = fakeClient()
    await fetchInbox(f.client, 'user-1', { limit: 30, before: '2026-12-31T10:00:00Z' })
    assert.ok(ops(f).includes('lt:created_at:2026-12-31T10:00:00Z'))
  })

  it('throws the database error instead of showing an empty inbox', async () => {
    const f = fakeClient({ data: null, error: new Error('boom') })
    await assert.rejects(fetchInbox(f.client, 'user-1'), /boom/)
  })

  it('returns nothing and asks nothing when nobody is signed in', async () => {
    const f = fakeClient()
    assert.deepEqual(await fetchInbox(f.client, null), [])
    assert.equal(f.calls.length, 0)
  })
})

describe('countUnread', () => {
  it('counts the person\'s own unread rows on the server, so the badge is right past the first page', async () => {
    const f = fakeClient({ count: 47, error: null })
    assert.equal(await countUnread(f.client, 'user-1'), 47)
    assert.ok(ops(f).includes('eq:user_id:user-1'))
    assert.ok(ops(f).includes('is:read_at:null'))
    assert.equal(f.calls[0].ops[0][2].count, 'exact')
    assert.equal(f.calls[0].ops[0][2].head, true)
  })
  it('is zero for nobody or on error', async () => {
    assert.equal(await countUnread(fakeClient().client, null), 0)
    assert.equal(await countUnread(fakeClient({ count: null, error: new Error('x') }).client, 'user-1'), 0)
  })
})

describe('changing a notification', () => {
  it('marks one read, only if it is the person\'s own', async () => {
    const f = fakeClient()
    await markNotificationRead(f.client, 'user-1', 'n1', '2026-12-31T01:00:00Z')
    assert.equal(f.calls[0].ops[0][0], 'update')
    assert.equal(f.calls[0].ops[0][1].read_at, '2026-12-31T01:00:00Z')
    assert.ok(ops(f).includes('eq:id:n1') && ops(f).includes('eq:user_id:user-1'))
  })

  it('marks one unread again', async () => {
    const f = fakeClient()
    await markNotificationUnread(f.client, 'user-1', 'n1')
    assert.equal(f.calls[0].ops[0][1].read_at, null)
    assert.ok(ops(f).includes('eq:user_id:user-1'))
  })

  it('marks all read, only the person\'s own unread rows', async () => {
    const f = fakeClient()
    await markAllNotificationsRead(f.client, 'user-1')
    assert.ok(ops(f).includes('eq:user_id:user-1'))
    assert.ok(ops(f).includes('is:read_at:null'))
  })

  it('deletes one row, only the person\'s own', async () => {
    const f = fakeClient({ data: [{ id: 'n1' }], error: null })
    await deleteNotification(f.client, 'user-1', 'n1')
    assert.equal(f.calls[0].ops[0][0], 'delete')
    assert.ok(ops(f).includes('eq:id:n1') && ops(f).includes('eq:user_id:user-1'))
  })

  it('says so when a delete removed nothing (not your row, or deleting is not allowed)', async () => {
    const f = fakeClient({ data: [], error: null })
    await assert.rejects(deleteNotification(f.client, 'user-1', 'n1'), /could not be deleted/)
  })

  it('"clear read" deletes read rows only and never an unread one', async () => {
    const f = fakeClient()
    await clearReadNotifications(f.client, 'user-1')
    assert.equal(f.calls[0].ops[0][0], 'delete')
    assert.ok(ops(f).includes('eq:user_id:user-1'))
    assert.ok(ops(f).includes('not:read_at:is:null'), 'only rows that have a read time')
  })

  it('refuses to change anything with no user or no id', async () => {
    const f = fakeClient()
    await deleteNotification(f.client, null, 'n1')
    await deleteNotification(f.client, 'user-1', '')
    await markNotificationRead(f.client, 'user-1', undefined)
    await clearReadNotifications(f.client, undefined)
    assert.equal(f.calls.length, 0)
  })

  it('reports a database error', async () => {
    const f = fakeClient({ data: null, error: new Error('denied') })
    await assert.rejects(deleteNotification(f.client, 'user-1', 'n1'), /denied/)
  })
})

describe('sorting rows for the screen', () => {
  const rows = [
    { id: 'a', read_at: null, created_at: '2026-12-31T05:00:00Z' }, // 1 pm Manila, 31 Dec
    { id: 'b', read_at: '2026-12-31T06:00:00Z', created_at: '2026-12-31T04:00:00Z' },
    { id: 'c', read_at: null, created_at: '2026-12-30T10:00:00Z' }, // 30 Dec Manila
    { id: 'd', read_at: '2026-12-29T10:00:00Z', created_at: '2026-12-28T10:00:00Z' },
  ]

  it('counts unread and total', () => {
    assert.deepEqual(inboxCounts(rows), { total: 4, unread: 2, read: 2 })
    assert.deepEqual(inboxCounts([]), { total: 0, unread: 0, read: 0 })
  })

  it('filters to unread only, keeps order', () => {
    assert.deepEqual(filterInbox(rows, 'unread').map((r) => r.id), ['a', 'c'])
    assert.deepEqual(filterInbox(rows, 'all').map((r) => r.id), ['a', 'b', 'c', 'd'])
  })

  it('groups by Manila day with Today and Yesterday named', () => {
    const now = new Date('2026-12-31T08:00:00Z') // 4 pm, 31 Dec in Manila
    const groups = groupInboxByDay(rows, now)
    assert.deepEqual(groups.map((g) => g.label), ['Today', 'Yesterday', 'Dec 28'])
    assert.deepEqual(groups[0].rows.map((r) => r.id), ['a', 'b'])
  })

  it('a row sent just after midnight Manila belongs to the new Manila day, not the UTC day', () => {
    const now = new Date('2026-12-31T08:00:00Z')
    const late = [{ id: 'x', read_at: null, created_at: '2026-12-30T17:30:00Z' }] // 1:30 am, 31 Dec Manila
    assert.equal(groupInboxByDay(late, now)[0].label, 'Today')
  })
})

describe('relativeTime', () => {
  const now = new Date('2026-12-31T08:00:00Z')
  it('reads as people say it', () => {
    assert.equal(relativeTime('2026-12-31T07:59:40Z', now), 'Just now')
    assert.equal(relativeTime('2026-12-31T07:55:00Z', now), '5m ago')
    assert.equal(relativeTime('2026-12-31T05:00:00Z', now), '3h ago')
  })
  it('falls back to the Manila time of day today and the date for older rows', () => {
    assert.equal(relativeTime('2026-12-30T23:00:00Z', now), '9h ago')
    assert.equal(relativeTime('2026-12-30T10:00:00Z', now), 'Yesterday, 6:00 PM')
    assert.equal(relativeTime('2026-12-31T00:30:00Z', new Date('2026-12-31T14:00:00Z')), 'Today, 8:30 AM')
    assert.equal(relativeTime('2026-12-20T02:30:00Z', now), 'Dec 20, 10:30 AM')
  })
  it('is empty for a missing or invalid time', () => {
    assert.equal(relativeTime(null, now), '')
    assert.equal(relativeTime('nonsense', now), '')
  })
})
