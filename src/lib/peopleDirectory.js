/** People directory tabs — crew vs TL vs branch admins vs HQ/office. */

export const PEOPLE_DIRECTORY_TABS = Object.freeze([
  { id: 'crew', label: 'Crew', roles: ['staff', 'detailer'] },
  { id: 'tl', label: 'Team Leads', roles: ['team_lead'] },
  { id: 'admins', label: 'Admins', roles: ['admin'] },
  { id: 'office', label: 'Office', roles: ['operations_lead', 'assistant_super_admin', 'marketing', 'sales', 'video_editor', 'investor', 'BossMich'] },
])

/** Roles that pick a shop branch. Marketing and Customer Rep are all-branches (19 Oct sheet). */
const BRANCH_PICKER_ROLES = new Set(['admin', 'team_lead', 'staff', 'detailer', 'video_editor', 'investor'])

export function usesMultiBranch(role, grants) {
  if (role === 'admin' || role === 'investor') return true
  if (role === 'assistant_super_admin' && grants && grants.branches_all === false) return true
  return false
}

/**
 * Branch fields to save for an edited person. Single-branch roles save the branch the form shows,
 * so the profile and its assignment always match. Multi-branch roles keep their main branch while
 * it is still ticked.
 */
export function branchFieldsToSave({ role, permission_grants, branch_slug, branch_slugs }) {
  const slugs = (branch_slugs || []).filter(Boolean)
  if (usesMultiBranch(role, permission_grants)) {
    return { branch_slug: slugs.includes(branch_slug) ? branch_slug : slugs[0] || branch_slug, branch_slugs: slugs }
  }
  const main = branch_slug || slugs[0] || null
  return { branch_slug: main, branch_slugs: main ? [main] : [] }
}

export function showBranchPicker(role, grants) {
  if (BRANCH_PICKER_ROLES.has(role)) return true
  if (role === 'assistant_super_admin' && grants && grants.branches_all === false) return true
  return false
}

export function personDirectoryTab(role) {
  const key = String(role || '')
  for (const tab of PEOPLE_DIRECTORY_TABS) {
    if (tab.roles.includes(key)) return tab.id
  }
  return 'office'
}

export function filterDirectoryPeople(people = [], { tab = 'crew', q = '', branch = '', status = 'all' } = {}) {
  const query = String(q || '').trim().toLowerCase()
  const branchKey = String(branch || '').trim()
  return (people || []).filter((row) => {
    if (tab && tab !== 'all' && personDirectoryTab(row.role) !== tab) return false
    if (status === 'active' && !row.is_active) return false
    if (status === 'inactive' && row.is_active) return false
    if (branchKey) {
      const slugs = row.branch_slugs?.length ? row.branch_slugs : row.branch_slug ? [row.branch_slug] : []
      if (!slugs.includes(branchKey)) return false
    }
    if (!query) return true
    const hay = `${row.full_name || ''} ${row.phone || ''} ${row.role || ''} ${(row.branch_slugs || []).join(' ')} ${row.branch_slug || ''}`.toLowerCase()
    return hay.includes(query)
  })
}

export function supervisorCandidates(people = []) {
  return (people || []).filter(
    (row) =>
      row.is_active &&
      (row.is_supervisor ||
        row.role === 'operations_lead' ||
        row.role === 'admin' ||
        row.role === 'BossMich' ||
        row.role === 'assistant_super_admin'),
  )
}
