import { internalRoleLabel } from '../auth/internalRoles.js'

/**
 * B-014: the last look before a broadcast goes out. Says in plain words who will get it, how, and
 * what it says. `wide` is true when it reaches everyone in a group, so the dialog can say so firmly.
 * @param {object} form the Broadcast form values
 * @param {{branches?: {slug: string, name?: string}[]}} [ctx]
 * @returns {{who: string, how: string, message: string, wide: boolean}}
 */
export function broadcastConfirmSummary(form = {}, { branches = [] } = {}) {
  const branchName = (slug) => branches.find((b) => b.slug === slug)?.name || slug || 'the chosen branch'
  const group = form.audience_group || 'customers'
  const parts = []
  let wide = false

  if (group !== 'employees') {
    const t = form.target_audience || 'all'
    if (t === 'branch') parts.push(`customers of ${branchName(form.branch_slug)}`)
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
