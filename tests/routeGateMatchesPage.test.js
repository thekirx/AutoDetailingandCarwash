// The router gate (allowRoute) must agree with the page's own check, so nobody is let in by the
// router only to be bounced to "Lane closed" by the page (D-024 and the 23 Dec Playwright matrix).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { allowRoute, canViewQueueOperations, isOwnerLevel } from '../src/auth/permissions.js'
import { canReviewDailySheet } from '../src/lib/dailySheet.js'

const people = [
  { role: 'BossMich' },
  { role: 'assistant_super_admin', permission_grants: {} },
  { role: 'assistant_super_admin', permission_grants: { queue_all: true, finance_view: true } },
  { role: 'operations_lead' },
  { role: 'admin', branch_slug: 'bacoor' },
  { role: 'team_lead', branch_slug: 'bacoor' },
  { role: 'sales' },
  { role: 'marketing' },
  { role: 'investor', branch_slug: 'bacoor' },
  { role: 'staff', branch_slug: 'bacoor' },
]
const label = (p) => `${p.role}${p.permission_grants && Object.keys(p.permission_grants).length ? '+grants' : ''}`

describe('route gate matches page guard', () => {
  for (const p of people) {
    // A ticket opens only for someone who may use the queue board AND whom the ticket page lets in: the router
    // never lets in to a "Lane closed" page (D-033), and Crew, who has no queue board, gets no ticket pages either.
    it(`${label(p)}: queue ticket page`, () => {
      assert.equal(allowRoute(p, 'queue-ticket'), allowRoute(p, 'queue') && canViewQueueOperations(p))
    })
    it(`${label(p)}: Owner-level settings (Tint Finder, Chatbot: content grant, D-104)`, () => {
      assert.equal(allowRoute(p, 'settings-owner'), isOwnerLevel(p, 'content'))
    })
    it(`${label(p)}: Daily-sheet rules`, () => {
      assert.equal(allowRoute(p, 'settings-daily-sheet'), canReviewDailySheet(p))
    })
  }
})
