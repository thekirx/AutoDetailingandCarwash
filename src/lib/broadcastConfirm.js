import { internalRoleLabel } from '../auth/internalRoles.js'

/**
 * B-014: the last look before a broadcast goes out. Says in plain words who will get it, how, and
 * what it says. `wide` is true when it reaches everyone in a group, so the dialog can say so firmly.
 * @param {object} form the Broadcast form values
 * @param {{branches?: {slug: string, name?: string}[]}} [ctx]
 * @returns {{who: string, how: string, message: string, wide: boolean}}
 */
export function broadcastConfirmSummary(form = {}, { branches = [], smartGroup = null } = {}) {
  const branchName = (slug) => branches.find((b) => b.slug === slug)?.name || slug || 'the chosen branch'
  const group = form.audience_group || 'customers'
  const parts = []
  let wide = false

  if (group !== 'employees') {
    const t = form.target_audience || 'all'
    if (smartGroup) {
      parts.push(`the ${smartGroup.count} customer${smartGroup.count === 1 ? '' : 's'} in the group "${smartGroup.name}"`)
    } else if (t === 'branch') parts.push(`customers of ${branchName(form.branch_slug)}`)
    else if (t === 'detailing') parts.push('customers who booked detailing')
    else if (t === 'wash') parts.push('customers who booked a car wash')
    else {
      parts.push('every customer who has the app on')
      wide = true
    }
  }
  if (group !== 'customers') {
    const s = form.employee_scope || 'all'
    if (s === 'branch') parts.push(`staff of ${branchName(form.branch_slug)}`)
    else if (s === 'roles') {
      const roles = (form.employee_roles || []).map((r) => internalRoleLabel(r)).join(', ')
      parts.push(`staff in these roles: ${roles || 'none chosen'}`)
    } else {
      parts.push('all staff')
      wide = true
    }
  }

  return {
    who: parts.join(' and '),
    how: 'It goes out now as a phone notification and cannot be recalled.',
    message: `${String(form.title || '').trim()}: ${String(form.body || '').trim()}`,
    wide,
  }
}

const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`

/** B-014: the reach count from a dry run, in words. Empty when there is no count yet. */
export function broadcastReachText(reach) {
  if (!reach || typeof reach.reach !== 'number') return ''
  if (reach.reach === 0) return 'This would reach nobody. Change who it goes to before sending.'
  // The server answers with opted_out; accept both spellings so the two can never drift apart.
  const optedOut = Number(reach.opted_out ?? reach.optedOut) || 0
  const off = optedOut > 0 ? `, and ${optedOut} more have notifications turned off` : ''
  return `This will reach ${people(reach.reach)}${off}.`
}

/** B-014: what a finished send really did, including the ones that failed or were skipped. */
export function broadcastSentText({ sent = 0, failed = 0, skipped = 0 } = {}) {
  const parts = [`Reached ${people(sent)}.`]
  if (failed) parts.push(`${failed} failed.`)
  if (skipped) parts.push(`${skipped} skipped (notifications turned off).`)
  return parts.join(' ')
}
