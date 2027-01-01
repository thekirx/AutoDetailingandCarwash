/** POS settings singleton defaults — payment methods + expense kinds for BA counter. */

import { PAYMENT_METHODS } from './paymentMethods.js'

export const DEFAULT_POS_EXPENSE_KINDS = Object.freeze([
  { value: 'daily', label: 'Daily expense' },
  { value: 'salary_carwash', label: 'Carwash salary' },
  { value: 'salary_detailer', label: 'Detailer salary' },
  { value: 'salary_tinter', label: 'Tinter salary' },
  { value: 'ca_repayment', label: 'CA repayment (crew paid back)' },
  { value: 'monthly', label: 'Monthly expense' },
  { value: 'other_branch', label: 'Other branch expense' },
  { value: 'other', label: 'Other' },
])

/**
 * D-140: the drawer reconciliation counts the keys `cash` and `gcash`. Their label may
 * change; the key may not, and neither may be removed. A new method starts in "Other".
 */
export const LOCKED_PAYMENT_KEYS = Object.freeze(['cash', 'gcash'])

export function isLockedPaymentKey(value) {
  return LOCKED_PAYMENT_KEYS.includes(String(value || '').trim().toLowerCase())
}

/** '' when the list keeps both built-in methods, else what to tell the owner. */
export function paymentMethodsProblem(methods = []) {
  const keys = new Set(methods.map((m) => String(m?.value || '').trim().toLowerCase()))
  const missing = LOCKED_PAYMENT_KEYS.filter((key) => !keys.has(key))
  if (!missing.length) return ''
  return `Keep ${missing.join(' and ')} in the list: the drawer count needs ${missing.length > 1 ? 'them' : 'it'}. You can rename the label, not the key.`
}

export function normalizePosSettings(row = {}) {
  const methods = Array.isArray(row.payment_methods) && row.payment_methods.length
    ? row.payment_methods
        .map((m) => {
          if (typeof m === 'string') {
            const hit = PAYMENT_METHODS.find((p) => p.value === m)
            return hit || { value: m, label: m }
          }
          if (m && typeof m === 'object' && m.value) {
            return { value: String(m.value), label: String(m.label || m.value) }
          }
          return null
        })
        .filter(Boolean)
    : PAYMENT_METHODS.map((m) => ({ ...m }))

  // A built-in the saved list lost goes back just after the one before it (cash first).
  LOCKED_PAYMENT_KEYS.forEach((key, at) => {
    const indexOfKey = (k) => methods.findIndex((m) => String(m.value).trim().toLowerCase() === k)
    if (indexOfKey(key) !== -1) return
    const before = at > 0 ? indexOfKey(LOCKED_PAYMENT_KEYS[at - 1]) : -1
    methods.splice(before + 1, 0, { ...PAYMENT_METHODS.find((p) => p.value === key) })
  })

  const kinds = Array.isArray(row.expense_kinds) && row.expense_kinds.length
    ? row.expense_kinds
        .map((k) => {
          if (typeof k === 'string') return { value: k, label: k }
          if (k && typeof k === 'object' && k.value) {
            return { value: String(k.value), label: String(k.label || k.value) }
          }
          return null
        })
        .filter(Boolean)
    : DEFAULT_POS_EXPENSE_KINDS.map((k) => ({ ...k }))

  return {
    id: 1,
    payment_methods: methods,
    expense_kinds: kinds,
  }
}

export function toPosSettingsRow(settings) {
  const n = normalizePosSettings(settings)
  return {
    id: 1,
    payment_methods: n.payment_methods,
    expense_kinds: n.expense_kinds,
    updated_at: new Date().toISOString(),
  }
}
