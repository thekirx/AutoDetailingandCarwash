import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'

// D-104 (owner rule, 28 Dec): the assistant owners have the Owner's access, area by area through their
// grants (isOwnerLevel(profile, grant)). A screen check that lets in only the Owner is a gap unless it is
// one of the by-design exceptions below, each with its reason. A new Owner-only check fails here until
// someone decides which it is. Public marketing pages are skipped (owner rule: never edited).
const repo = path.resolve(import.meta.dirname, '..')
const root = path.join(repo, 'src')
const serverRoot = path.join(repo, 'server')
const SKIP = [/^pages[\\/]PublicLandingPage\.jsx$/, /^components[\\/]public[\\/]/, /^auth[\\/]permissions\.js$/]
const OWNER_ONLY = /isSuperAdmin\(|[!=]==\s*ROLES\.SUPER_ADMIN|[!=]==\s*'BossMich'|ROLES\.SUPER_ADMIN\s*[!=]==|[!=]==\s*SUPER\b/
const MENTIONS_ASSISTANT = /isAssistantSuperAdmin|ASSISTANT_SUPER_ADMIN|'assistant_super_admin'|isOwnerLevel|\bASSISTANT\b|canCallerWriteFinance/

// file → [text on the line, why the Owner alone is right there]
const BY_DESIGN = {
  'auth/AuthProvider.jsx': [['isSuperAdmin: isSuperAdmin(profile)', 'exposes the flag; not a gate']],
  'lib/adminApi.js': [["v.role === 'BossMich'", "the Owner's own account is never changed by others"], ["existing.role === 'BossMich'", 'the Owner cannot be deactivated']],
  'lib/opsValidation.js': [["role === 'BossMich'", 'the Owner cannot be reassigned']],
  'pages/PeopleManagePage.jsx': [["target.role === 'BossMich'", "nobody edits the Owner's account"]],
  'lib/dailySheet.js': [["profile?.role === 'BossMich') return true", 'only the Owner may approve a sheet they sent; everyone else needs a second person (audit)']],
  'pages/MyPayslipsPage.jsx': [['const isOwner = isSuperAdmin(profile)', "issues the Owner's own payslip (the section below is the Owner's pay)"], ['{isOwner ? (', "issues the Owner's own payslip"]],
  'pages/MonthlyPayrollPage.jsx': [["role === 'BossMich') return 'Owner'", 'label']],
  'pages/SuperAdminFloorBoard.jsx': [["ROLES.SUPER_ADMIN ? 'Super Admin' : 'Network'", 'label']],
  'pages/crew/CrewAttendancePanels.jsx': [['!isSuperAdmin(profile) && profile.role !== ROLES.INVESTOR', 'the Owner has no time clock']],
  'queue/queueLogic.js': [['BOSS_MICH_ROLE = ROLES.SUPER_ADMIN', 'constant']],
  '../server/provisionStaff.mjs': [['if (target.role === SUPER) throw', "nobody edits the Owner's account"]],
}

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name)
    return d.isDirectory() ? files(p) : /\.(jsx?|mjs)$/.test(d.name) ? [p] : []
  })
}

function gaps() {
  const out = []
  for (const file of [...files(root), ...files(serverRoot)]) {
    const rel = file.startsWith(serverRoot) ? path.join('..', 'server', path.relative(serverRoot, file)) : path.relative(root, file)
    if (SKIP.some((re) => re.test(rel))) continue
    const key = rel.split(path.sep).join('/')
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/)
    lines.forEach((line, i) => {
      if (!OWNER_ONLY.test(line) || /^\s*(import|\*|\/\/)/.test(line) || /function isSuperAdmin/.test(line)) return
      // Only the same expression counts: the line, plus lines joined to it by || or && (a multi-line condition).
      let a = i
      let b = i
      while (a > 0 && /(\|\||&&|\(|=)\s*$/.test(lines[a - 1])) a -= 1
      while (b < lines.length - 1 && (/(\|\||&&|\()\s*$/.test(lines[b]) || /^\s*(\|\||&&)/.test(lines[b + 1]))) b += 1
      // "Owner first, then the assistant owner": an early return true followed by the assistant check.
      if (/\)\s*return true\b/.test(line) && MENTIONS_ASSISTANT.test(lines.slice(i + 1, i + 5).join('\n'))) return
      const near = lines.slice(a, b + 1).join('\n')
      if (MENTIONS_ASSISTANT.test(near)) return
      if ((BY_DESIGN[key] || []).some(([text]) => line.includes(text))) return
      out.push(`${key}:${i + 1}  ${line.trim().slice(0, 110)}`)
    })
  }
  return out
}

describe('assistant owners have the Owner’s access on every screen (D-104)', () => {
  it('no Owner-only screen check is left except the by-design ones', () => {
    assert.deepEqual(gaps(), [])
  })

  it('every by-design exception still exists (remove it here when the code goes)', () => {
    for (const [key, list] of Object.entries(BY_DESIGN)) {
      const src = fs.readFileSync(path.join(root, key), 'utf8')
      for (const [text] of list) assert.ok(src.includes(text), `${key}: "${text}" is gone; drop it from BY_DESIGN`)
    }
  })
})
