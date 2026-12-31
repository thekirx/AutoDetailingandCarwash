// The POS counter screen's source: PosPage.jsx plus the panels split out of it (B-008). Source checks about the
// counter read this, so moving a panel into its own file does not break a check that still holds.
import { readFileSync } from 'node:fs'

export const POS_COUNTER_PARTS = [
  'src/pages/PosPage.jsx',
  'src/pages/pos/PosOrderLine.jsx',
  'src/pages/pos/PosCustomerPerks.jsx',
  'src/pages/pos/PosOrderBreakdown.jsx',
  'src/pages/pos/PosTicketHeader.jsx',
  'src/pages/pos/PosTicketModifyForm.jsx',
]

export function posCounterSource(root = '.') {
  return POS_COUNTER_PARTS.map((file) => readFileSync(`${root}/${file}`, 'utf8')).join('\n')
}
