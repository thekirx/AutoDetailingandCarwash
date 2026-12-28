// Who the tests act as. Generated from the real role list (src/auth/permissions.js) and the branch list,
// so a new role or branch is picked up without editing any test.
import { ROLES, allowRoute } from '../../src/auth/permissions.js'

/** Branches as read from the production `branches` table on 23 Dec 2026. Live runs re-read the table (branches.js). */
export const KNOWN_BRANCHES = [
  { slug: 'bacoor', name: 'Bacoor', is_active: true, coming_soon: false },
  { slug: 'batangas', name: 'Batangas', is_active: true, coming_soon: false },
  { slug: 'dasmarinas', name: 'Dasmariñas', is_active: false, coming_soon: true },
  { slug: 'imus', name: 'Imus', is_active: false, coming_soon: true },
]

/** Roles whose screens and data depend on one branch. Everyone else sees all branches. */
export const BRANCH_SCOPED = new Set([ROLES.ADMIN, ROLES.TEAM_LEAD, ROLES.STAFF, ROLES.DETAILER, ROLES.INVESTOR])

/** Short ids used in test titles, tags, file names and the QA account emails. */
export const ROLE_IDS = {
  [ROLES.SUPER_ADMIN]: 'boss',
  [ROLES.ASSISTANT_SUPER_ADMIN]: 'asa',
  [ROLES.ADMIN]: 'admin',
  [ROLES.OPERATIONS_LEAD]: 'opslead',
  [ROLES.TEAM_LEAD]: 'tl',
  [ROLES.SALES]: 'sales',
  [ROLES.STAFF]: 'crew',
  [ROLES.MARKETING]: 'marketing',
  [ROLES.DETAILER]: 'detailer',
  [ROLES.VIDEO_EDITOR]: 'video',
  [ROLES.INVESTOR]: 'investor',
  customer: 'customer',
}

export const LABELS = {
  boss: 'Owner (Super Admin)', asa: 'Assistant Super Admin', admin: 'Branch Admin', opslead: 'Operations Lead',
  tl: 'Team Lead', sales: 'Customer Rep', crew: 'Crew', marketing: 'Marketing', detailer: 'Detailer',
  video: 'Video Editor', investor: 'Investor', customer: 'Customer', guest: 'Guest (signed out)',
}

/**
 * Every persona: one per global role, one per branch for branch-scoped roles, plus customer and guest.
 * @param {{ branches?: typeof KNOWN_BRANCHES, perBranch?: boolean }} opts
 *   perBranch=false keeps one branch (Bacoor) per scoped role, for the fast mocked matrix where the branch
 *   changes no screen logic; live runs use perBranch=true because data and RLS differ per branch.
 */
export function personas({ branches = KNOWN_BRANCHES, perBranch = true } = {}) {
  const out = []
  for (const role of Object.values(ROLES)) {
    const rid = ROLE_IDS[role]
    if (BRANCH_SCOPED.has(role)) {
      for (const b of perBranch ? branches : branches.slice(0, 1)) out.push(make(rid, role, b.slug))
    } else out.push(make(rid, role, null))
  }
  out.push({ id: 'customer', role: 'customer', branch: null, label: LABELS.customer, profile: { id: 'system-customer', email: 'customer.fixture@example.invalid', role: 'customer' } })
  out.push({ id: 'guest', role: null, branch: null, label: LABELS.guest, profile: 'anonymous' })
  return out
}

function make(rid, role, branch) {
  const id = branch ? `${rid}-${branch}` : rid
  return {
    id, role, branch,
    label: `${LABELS[rid]}${branch ? ` · ${branch}` : ''}`,
    profile: {
      id: `system-${id}`, email: `${id}@fixture.example.invalid`, role, full_name: `QA ${LABELS[rid]}${branch ? ` ${branch}` : ''}`,
      branch_slug: branch, branch_slugs: branch ? [branch] : null, permission_grants: {}, is_active: true,
    },
  }
}

/** True when the role may open an operations route guarded by `gate` (null gate = every ops role). */
/**
 * Whether a persona may open a route with this gate. Pass `realProfile` (the account's own staff row) on live
 * targets: a real account can hold extra grants (e.g. a General Admin with finance), and the app follows those.
 */
export function mayOpen(persona, gate, realProfile = null) {
  if (!persona.role || persona.role === 'customer') return false
  const profile = realProfile ? { ...persona.profile, ...realProfile, permission_grants: realProfile.permission_grants ?? {} } : persona.profile
  return gate == null ? true : allowRoute(profile, gate)
}

/**
 * The screens a persona's page walk covers. One definition, used by the walk and by COVERAGE.md,
 * so "expected" and "walked" can never disagree.
 * Guests skip /operations/* standalone screens (sign-in redirects once signed out is the default) and
 * /account/set-password (needs a one-time link token); those are covered by journeys.
 */
export function screensFor(persona, routes) {
  if (!persona.role) return routes.filter((r) => r.layout === 'public' || (r.layout === 'standalone' && !r.path.startsWith('/operations/') && r.path !== '/account/set-password'))
  if (persona.role === 'customer') return routes.filter((r) => r.layout === 'customer')
  return routes.filter((r) => r.layout === 'operations' && mayOpen(persona, r.gate))
}
