/**
 * Seed BossMich, Admin, Team Lead, Sales, staff, and demo customer with known passwords.
 * Run: node scripts/seed-floor-accounts.mjs
 *
 * Default passwords (change after first login):
 *   bossmich@hakumautocare.com     → $VITE_DEMO_PASSWORD_BOSS
 *   admin@hakumautocare.com        → $VITE_DEMO_PASSWORD_ADMIN
 *   teamlead@hakumautocare.com     → $VITE_DEMO_PASSWORD_TL
 *   sales@hakumautocare.com        → $VITE_DEMO_PASSWORD_SALES
 *   staff1@hakumautocare.com       → $VITE_DEMO_PASSWORD_STAFF
 *   marketing@hakumautocare.com    → $VITE_DEMO_PASSWORD_MARKETING
 *   assistant@hakumautocare.com    → $VITE_DEMO_PASSWORD_ASA
 *   opslead@hakumautocare.com      → $VITE_DEMO_PASSWORD_OPSLEAD
 *   detailer@hakumautocare.com     → $VITE_DEMO_PASSWORD_DETAILER
 *   video@hakumautocare.com        → $VITE_DEMO_PASSWORD_VIDEO
 *   investor@hakumautocare.com     → $VITE_DEMO_PASSWORD_INVESTOR
 *   demo.customer@…                → $VITE_DEMO_PASSWORD_CUSTOMER
 *
 * (cashier demos removed — Part 9)
 */
import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { setAssistantGrantsPreset } from '../src/auth/permissions.js'
import { demoPassword } from '../src/lib/demoAccounts.js'

// ponytail: load .env without adding dotenv dependency
const envPath = resolve(process.cwd(), '.env')
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq < 1) continue
    const k = trimmed.slice(0, eq).trim()
    const v = trimmed.slice(eq + 1).trim()
    if (!process.env[k]) process.env[k] = v
  }
}

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })

const TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

/** Active floor branches for demo seeds — prefers real shops, never HQ-only. */
async function resolveSeedBranches() {
  const envList = String(process.env.SEED_BRANCHES || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const { data, error } = await admin
    .from('branches')
    .select('slug, name, is_active, coming_soon, is_archived')
    .eq('is_archived', false)
    .order('name')
  if (error) throw error
  const live = (data || []).filter((b) => b.is_active !== false && !b.coming_soon)
  if (envList.length) {
    const set = new Set(envList)
    const picked = live.filter((b) => set.has(b.slug))
    if (picked.length) return picked.map((b) => b.slug)
  }
  const preferred = live.filter((b) => !String(b.slug).startsWith('aud-') && b.slug !== 'hq')
  const slugs = (preferred.length ? preferred : live).map((b) => b.slug)
  if (!slugs.length) throw new Error('No active branches found to seed')
  return slugs
}

const DETAILING_SERVICES = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Ceramic Coating',
    slug: 'ceramic-coating',
    price_minor: 1_500_000,
    duration_minutes: 480,
    display_order: 10,
    description: 'Multi-day ceramic coating. Crew required.',
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    name: 'Paint Maintenance',
    slug: 'paint-maintenance',
    price_minor: 350_000,
    duration_minutes: 180,
    display_order: 15,
    description: 'Follow-up paint maintenance for Ceramic Coating and PPF.',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Nano Ceramic Tint',
    slug: 'nano-ceramic-tint',
    price_minor: 800_000,
    duration_minutes: 360,
    display_order: 20,
    description: 'Multi-day nano ceramic window tint. Crew required.',
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Paint Protection Film (PPF)',
    slug: 'paint-protection-film',
    price_minor: 2_500_000,
    duration_minutes: 720,
    display_order: 30,
    description: 'Multi-day PPF install. Crew required.',
  },
]

async function seedFloorDetailingServices() {
  for (const svc of DETAILING_SERVICES) {
    const { error } = await admin.from('services').upsert(
      {
        ...svc,
        pay_category: 'detailing',
        is_active: true,
        is_archived: false,
      },
      { onConflict: 'slug' },
    )
    if (error) throw error
    const sizes = [
      { size_slug: 'small', price_minor: Math.round(svc.price_minor * 0.85) },
      { size_slug: 'medium', price_minor: svc.price_minor },
      { size_slug: 'large', price_minor: Math.round(svc.price_minor * 1.2) },
      { size_slug: 'extra_large', price_minor: Math.round(svc.price_minor * 1.4) },
    ]
    const { error: sizeErr } = await admin.from('service_size_prices').upsert(
      sizes.map((row) => ({ service_id: svc.id, ...row })),
      { onConflict: 'service_id,size_slug' },
    )
    if (sizeErr) throw sizeErr
    console.log('Detailing service', svc.slug)
  }
}

async function ensureAuthUser({ email, password, full_name, user_metadata = {} }) {
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name, ...user_metadata },
  })
  if (!error && created?.user) return created.user

  let page = 1
  let found = null
  for (;;) {
    const { data, error: listError } = await admin.auth.admin.listUsers({ page, perPage: 100 })
    if (listError) throw listError
    found = data.users.find((u) => (u.email || '').toLowerCase() === email.toLowerCase()) || null
    if (found || !data.users.length || data.users.length < 100) break
    page += 1
  }
  if (!found) throw error || new Error(`Unable to create or find ${email}`)
  await admin.auth.admin.updateUserById(found.id, {
    password,
    email_confirm: true,
    user_metadata: { ...found.user_metadata, full_name, ...user_metadata },
  })
  return found
}

async function upsertStaffProfile(user, { full_name, role, branch_slug, phone = null, permission_grants = undefined }) {
  const row = {
    id: user.id,
    full_name,
    role,
    branch_slug,
    phone,
    is_active: true,
    is_archived: false,
  }
  if (permission_grants !== undefined) row.permission_grants = permission_grants
  const { error } = await admin.from('staff_profiles').upsert(row, { onConflict: 'id' })
  if (error) throw error
  return user.id
}

async function markPresent(staffId, markedBy, branchSlug) {
  const { error } = await admin.from('staff_attendance').upsert(
    {
      staff_id: staffId,
      branch_slug: branchSlug,
      attendance_date: TODAY,
      status: 'present',
      checked_in_at: new Date().toISOString(),
      checked_out_at: null,
      marked_by: markedBy,
    },
    { onConflict: 'staff_id,attendance_date' },
  )
  if (error) throw error
}

async function archiveOrphanStaff(keepIds, branchSlug) {
  const { data: rows } = await admin
    .from('staff_profiles')
    .select('id, full_name, role')
    .eq('branch_slug', branchSlug)
    .eq('role', 'staff')
    .eq('is_active', true)

  for (const row of rows || []) {
    if (keepIds.has(row.id)) continue
    const { data: auth } = await admin.auth.admin.getUserById(row.id)
    if (auth?.user) continue
    await admin
      .from('staff_profiles')
      .update({ is_active: false, is_archived: true })
      .eq('id', row.id)
    console.log('archived orphan staff profile', row.full_name, row.id)
  }
}

async function main() {
  const branches = await resolveSeedBranches()
  const primary = branches.includes('bacoor') ? 'bacoor' : branches[0]
  const secondary = branches.find((s) => s !== primary) || null
  console.log('Seeding floor accounts for', TODAY, 'branches=', branches.join(','), 'primary=', primary)

  await seedFloorDetailingServices()

  const boss = await ensureAuthUser({
    email: 'bossmich@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_BOSS'),
    full_name: 'BossMich',
  })
  await upsertStaffProfile(boss, { full_name: 'BossMich', role: 'BossMich', branch_slug: null })
  console.log('BossMich', boss.id)

  const branchAdmin = await ensureAuthUser({
    email: 'admin@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_ADMIN'),
    full_name: 'Branch Admin',
  })
  await upsertStaffProfile(branchAdmin, {
    full_name: 'Branch Admin',
    role: 'admin',
    branch_slug: primary,
    phone: '09170000001',
  })
  // Multi-branch: BA can also see secondary shop when present
  await admin.from('staff_branch_assignments').delete().eq('staff_id', branchAdmin.id)
  await admin
    .from('staff_branch_assignments')
    .insert(branches.map((slug) => ({ staff_id: branchAdmin.id, branch_slug: slug })))
  console.log('Admin', branchAdmin.id, 'branches', branches.join(','))

  const tlUser = await ensureAuthUser({
    email: 'teamlead@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_TL'),
    full_name: 'TL Test Account',
  })
  await upsertStaffProfile(tlUser, { full_name: 'TL Test Account', role: 'team_lead', branch_slug: primary })
  console.log('Team Lead', tlUser.id, primary)

  if (secondary) {
    const tl2 = await ensureAuthUser({
      email: 'tl.batangas@hakumautocare.com',
      password: demoPassword('VITE_DEMO_PASSWORD_TL'),
      full_name: 'Batangas Team Lead',
    })
    await upsertStaffProfile(tl2, { full_name: 'Batangas Team Lead', role: 'team_lead', branch_slug: secondary })
    console.log('Team Lead (Batangas)', tl2.id, secondary)

    const admin2 = await ensureAuthUser({
      email: 'admin2@hakumautocare.com',
      password: demoPassword('VITE_DEMO_PASSWORD_ADMIN'),
      full_name: 'Site Admin',
    })
    await upsertStaffProfile(admin2, {
      full_name: 'Site Admin',
      role: 'admin',
      branch_slug: secondary,
      phone: '09170000011',
    })
    await admin.from('staff_branch_assignments').delete().eq('staff_id', admin2.id)
    await admin.from('staff_branch_assignments').insert([{ staff_id: admin2.id, branch_slug: secondary }])
    console.log('Admin (Batangas)', admin2.id, secondary)
  }

  const salesUser = await ensureAuthUser({
    email: 'sales@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_SALES'),
    full_name: 'Sales Desk',
  })
  await upsertStaffProfile(salesUser, {
    full_name: 'Sales Desk',
    role: 'sales',
    branch_slug: primary,
    phone: '09170000015',
  })
  await admin.from('staff_branch_assignments').delete().eq('staff_id', salesUser.id)
  await admin
    .from('staff_branch_assignments')
    .insert(branches.map((slug) => ({ staff_id: salesUser.id, branch_slug: slug })))
  console.log('Sales', salesUser.id, 'branches', branches.join(','))

  const staffDefs = [
    { email: 'staff1@hakumautocare.com', full_name: 'Crew One', phone: '09170001111', branch: primary },
    { email: 'staff2@hakumautocare.com', full_name: 'Crew Two', phone: '09170002222', branch: primary },
    { email: 'staff3@hakumautocare.com', full_name: 'Crew Three', phone: '09170003333', branch: secondary || primary },
  ]
  const staffIds = new Set()
  for (const def of staffDefs) {
    const user = await ensureAuthUser({
      email: def.email,
      password: demoPassword('VITE_DEMO_PASSWORD_STAFF'),
      full_name: def.full_name,
    })
    await upsertStaffProfile(user, {
      full_name: def.full_name,
      role: 'staff',
      branch_slug: def.branch,
      phone: def.phone,
    })
    // Keep the assignment on the same branch as the profile; both grant access.
    const { error: clearErr } = await admin.from('staff_branch_assignments').delete().eq('staff_id', user.id)
    if (clearErr) throw clearErr
    const { error: assignErr } = await admin
      .from('staff_branch_assignments')
      .insert({ staff_id: user.id, branch_slug: def.branch })
    if (assignErr) throw assignErr
    await markPresent(user.id, tlUser.id, def.branch)
    staffIds.add(user.id)
    console.log('Staff', def.email, user.id, def.branch, 'present', TODAY)
  }

  for (const slug of branches) {
    await archiveOrphanStaff(staffIds, slug)
  }

  const marketing = await ensureAuthUser({
    email: 'marketing@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_MARKETING'),
    full_name: 'Marketing Lead',
  })
  await upsertStaffProfile(marketing, {
    full_name: 'Marketing Lead',
    role: 'marketing',
    branch_slug: primary,
    phone: '09170000021',
  })
  await admin.from('staff_branch_assignments').delete().eq('staff_id', marketing.id)
  await admin
    .from('staff_branch_assignments')
    .insert(branches.map((slug) => ({ staff_id: marketing.id, branch_slug: slug })))
  console.log('Marketing', marketing.id, 'branches', branches.join(','))

  const asa = await ensureAuthUser({
    email: 'assistant@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_ASA'),
    full_name: 'Luci',
  })
  await upsertStaffProfile(asa, {
    full_name: 'Luci',
    role: 'assistant_super_admin',
    branch_slug: null,
    phone: '09170000030',
    permission_grants: setAssistantGrantsPreset('all'),
  })
  console.log('Assistant Super Admin (Luci)', asa.id)

  const robert = await ensureAuthUser({
    email: 'robert@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_ASA'),
    full_name: 'Robert',
  })
  await upsertStaffProfile(robert, {
    full_name: 'Robert',
    role: 'assistant_super_admin',
    branch_slug: null,
    phone: '09170000032',
    permission_grants: setAssistantGrantsPreset('all'),
  })
  console.log('Assistant Super Admin (Robert)', robert.id)

  const opsLead = await ensureAuthUser({
    email: 'opslead@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_OPSLEAD'),
    full_name: 'Operations Lead',
  })
  await upsertStaffProfile(opsLead, {
    full_name: 'Operations Lead',
    role: 'operations_lead',
    branch_slug: null,
    phone: '09170000031',
  })
  await admin.from('staff_profiles').update({ attendance_enabled: false }).eq('id', opsLead.id)
  console.log('Operations Lead', opsLead.id)

  const detailer = await ensureAuthUser({
    email: 'detailer@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_DETAILER'),
    full_name: 'Demo Detailer',
  })
  await upsertStaffProfile(detailer, {
    full_name: 'Demo Detailer',
    role: 'detailer',
    branch_slug: primary,
    phone: '09170000040',
  })
  await admin
    .from('staff_profiles')
    .update({ attendance_enabled: true, geofence_enabled: true })
    .eq('id', detailer.id)
  console.log('Detailer', detailer.id)

  const video = await ensureAuthUser({
    email: 'video@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_VIDEO'),
    full_name: 'Demo Video Editor',
  })
  await upsertStaffProfile(video, {
    full_name: 'Demo Video Editor',
    role: 'video_editor',
    branch_slug: primary,
    phone: '09170000041',
  })
  console.log('Video Editor', video.id)

  const investor = await ensureAuthUser({
    email: 'investor@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_INVESTOR'),
    full_name: 'Demo Investor',
  })
  await upsertStaffProfile(investor, {
    full_name: 'Demo Investor',
    role: 'investor',
    branch_slug: null,
    phone: '09170000042',
  })
  console.log('Investor', investor.id)

  const demo = await ensureAuthUser({
    email: 'demo.customer@hakumautocare.com',
    password: demoPassword('VITE_DEMO_PASSWORD_CUSTOMER'),
    full_name: 'Demo Customer',
    user_metadata: {
      role: 'customer',
      phone: '09180000001',
      must_set_password: false,
    },
  })
  await admin.from('customers').upsert(
    {
      id: demo.id,
      role: 'customer',
      full_name: 'Demo Customer',
      first_name: 'Demo',
      last_name: 'Customer',
      phone: '09180000001',
      email: 'demo.customer@hakumautocare.com',
      is_archived: false,
    },
    { onConflict: 'id' },
  )
  console.log('Demo customer', demo.id)

  console.log('Done.')
  console.log(
    JSON.stringify(
      {
        bossmich: 'bossmich@hakumautocare.com / $VITE_DEMO_PASSWORD_BOSS',
        admin: 'admin@hakumautocare.com / $VITE_DEMO_PASSWORD_ADMIN',
        teamlead: 'teamlead@hakumautocare.com / $VITE_DEMO_PASSWORD_TL',
        sales: 'sales@hakumautocare.com / $VITE_DEMO_PASSWORD_SALES',
        staff: 'staff1|2|3@hakumautocare.com / $VITE_DEMO_PASSWORD_STAFF (Crew 1–3 · present on Bacoor)',
        marketing: 'marketing@hakumautocare.com / $VITE_DEMO_PASSWORD_MARKETING',
        assistant: 'assistant@hakumautocare.com / $VITE_DEMO_PASSWORD_ASA',
        opslead: 'opslead@hakumautocare.com / $VITE_DEMO_PASSWORD_OPSLEAD',
        detailer: 'detailer@hakumautocare.com / $VITE_DEMO_PASSWORD_DETAILER',
        video: 'video@hakumautocare.com / $VITE_DEMO_PASSWORD_VIDEO',
        investor: 'investor@hakumautocare.com / $VITE_DEMO_PASSWORD_INVESTOR',
        customer: 'demo.customer@hakumautocare.com / $VITE_DEMO_PASSWORD_CUSTOMER',
        attendance_date: TODAY,
      },
      null,
      2,
    ),
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
