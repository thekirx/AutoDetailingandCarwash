/** Who still owes a cash advance. Same ledger as the Daily Sheet and My advances. */
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { listBranches } from '@/lib/adminApi'
import { cashAdvanceBalanceLabel, cashAdvanceBalances, loadScopedCashAdvanceLedger } from '@/lib/cashAdvanceBalance'
import { formatAccounting } from '@/lib/dailySheet'
import { loadCashAdvanceLedger, sheetErrorMessage } from '@/lib/dailySheetApi'

export default function PosCashAdvancePanel({ branch, branchLabel = '' }) {
  const { profile } = useAuth()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setLoading(true)
    setError('')
    loadScopedCashAdvanceLedger(branch || 'all', profile, {
      loadLedgerFn: loadCashAdvanceLedger,
      listBranchesFn: listBranches,
    })
      .then((data) => {
        if (live) setRows(data)
      })
      .catch((err) => {
        if (live) {
          setRows([])
          setError(sheetErrorMessage(err))
          toast.error(sheetErrorMessage(err))
        }
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [branch, profile])

  const people = cashAdvanceBalances(rows)
  const owing = people.filter((row) => row.remainingMinor > 0)
  const settled = people.filter((row) => row.remainingMinor <= 0 && row.givenMinor > 0)

  return (
    <div className="flex flex-col gap-3" aria-label="Cash advance summary">
      <p className="text-sm text-muted-foreground">
        {branchLabel ? `${branchLabel}. ` : ''}
        Cash given on the Daily Sheet, minus what has been paid back. This is not an expense.
      </p>
      {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {error ? <p role="alert" className="rounded-xl border border-destructive/40 p-4 text-sm text-destructive">Could not load cash advances. {error}</p> : null}
      {!loading && !error && !owing.length ? (
        <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">Nobody still owes a cash advance.</p>
      ) : null}
      {owing.length ? (
        <ul className="flex flex-col gap-2">
          {owing.map((row) => (
            <li key={row.staffId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-4 py-3">
              <span className="font-medium">{row.name}</span>
              <span className="text-sm font-semibold tabular-nums">{formatAccounting(row.remainingMinor)} still owed</span>
            </li>
          ))}
        </ul>
      ) : null}
      {settled.length ? (
        <details className="rounded-xl border border-border px-4 py-3">
          <summary className="min-h-11 cursor-pointer text-sm font-medium">Paid up ({settled.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {settled.map((row) => (
              <li key={row.staffId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{row.name}</span>
                <span className="text-muted-foreground">{cashAdvanceBalanceLabel(row)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}
