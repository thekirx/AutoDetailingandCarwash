// QA staff accounts: one per branch-scoped role per branch, so every branch can run the whole day.
// Created through the app's own Owner → Employees → Create employee account flow
// (e2e/live/account-creation.spec.js), never by SQL. Emails are reserved and never receive mail
// (the server creates them already confirmed). Names carry "[E2E]" so people can tell them apart.
import { KNOWN_BRANCHES } from './personas.js'

const ROLES = [
  { rid: 'admin', role: 'admin', label: 'Branch Admin', option: /^Branch Admin/ },
  { rid: 'tl', role: 'team_lead', label: 'Team Lead', option: /^Team Lead/ },
  { rid: 'crew', role: 'staff', label: 'Crew A', option: /^Crew$/ },
  { rid: 'crewb', role: 'staff', label: 'Crew B', option: /^Crew$/ },
  { rid: 'detailer', role: 'detailer', label: 'Detailer', option: /^Detailer/ },
  { rid: 'investor', role: 'investor', label: 'Investor', option: /^Investor/ },
]

/** Every QA account: { id, personaId, email, fullName, role, roleOption, branch } */
export function qaAccounts(branches = KNOWN_BRANCHES) {
  const out = []
  for (const b of branches) {
    for (const r of ROLES) {
      out.push({
        id: `qa-${r.rid}-${b.slug}`,
        personaId: `${r.rid === 'crewb' ? 'crewb' : r.rid}-${b.slug}`,
        email: `qa.${r.rid}.${b.slug}@hakumautocare.com`,
        fullName: `QA ${r.label} ${b.name} [E2E]`,
        role: r.role,
        roleOption: r.option,
        branch: b.slug,
        branchName: b.name,
      })
    }
  }
  return out
}
