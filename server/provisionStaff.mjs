/**
 * Server-only ops account provisioning (service role).
 * BossMich may create admin + assistant_super_admin + crew; admin/assistant may create TL/staff;
 * team_lead may create staff for their own branch.
 */
import { isStaffAssignableBranch } from '../src/lib/branchAssignable.js'
import { handleFormResultsAction } from './formResultsStore.mjs'
import { requireActiveStaff } from './staffAuth.mjs'
import { adminClient } from './supabaseAdmin.mjs'

const SUPER = 'BossMich'
const ASSISTANT = 'assistant_super_admin'
const ADMIN = 'admin'
const TEAM_LEAD = 'team_lead'
const SCOPED_STAFF_ASSIGNMENT_ROLES = [
  'admin',
  'team_lead',
  'staff',
  'marketing',
  'sales',
  'detailer',
  'video_editor',
  'investor',
]

/** Resolve the unique branch slugs a branch-scoped manager (Admin / Team Lead) may act on. */
export function resolveManagerBranches(caller) {
  const fromList = Array.isArray(caller?.branch_slugs)
    ? caller.branch_slugs.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)
    : []
  const single = caller?.branch_slug ? String(caller.branch_slug).trim().toLowerCase() : ''
  const merged = [...new Set([...fromList, ...(single ? [single] : [])])]
  if (caller?.role === TEAM_LEAD && single) return [single]
  return merged
}

/**
 * Validate and resolve the target branch slug for a branch-scoped manager.
 * Multi-branch Admins may pick any of their assigned branches; single-branch
 * Team Leads remain locked to their own site. Out-of-scope branches throw 403.
 */
export function resolveScopedTargetBranch(caller, requestedBranch) {
  const allowed = resolveManagerBranches(caller)
  if (!allowed.length) {
    throw Object.assign(
      new Error('Your account has no branch. Ask Super Admin to assign one.'),
      { status: 403 },
    )
  }
  const req = requestedBranch ? String(requestedBranch).trim().toLowerCase() : ''
  if (!req) return allowed[0]
  if (!allowed.includes(req)) {
    throw Object.assign(
      new Error(`Branch "${req}" is outside your assigned branch scope.`),
      { status: 403 },
    )
  }
  return req
}

/** Roles a caller may assign. */
export function creatableRolesFor(callerRole, grants = {}) {
  // An assistant owner with rbac_edit creates the same roles as the Owner (owner decision 28 Dec 2026).
  if (callerRole === SUPER || (callerRole === ASSISTANT && grants?.rbac_edit === true)) {
    return [
      'admin',
      'assistant_super_admin',
      'operations_lead',
      'team_lead',
      'staff',
      'marketing',
      'sales',
      'detailer',
      'video_editor',
      'investor',
    ]
  }
  if (callerRole === ADMIN || callerRole === ASSISTANT) {
    return ['team_lead', 'staff', 'detailer']
  }
  if (callerRole === TEAM_LEAD) {
    return ['staff']
  }
  return []
}

function randomTempPassword() {
  return `Hakum-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}!`
}

function normalizeUsername(raw) {
  const username = String(raw || '').trim().toLowerCase()
  if (!username) return null
  if (username.length < 3) throw Object.assign(new Error('Username must be at least 3 characters.'), { status: 400 })
  if (!/^[a-z0-9._-]+$/.test(username)) {
    throw Object.assign(new Error('Username may only use letters, numbers, dots, underscores, or hyphens.'), { status: 400 })
  }
  return username
}

async function assertStaffManagerCaller(admin, accessToken) {
  const staff = await requireActiveStaff(admin, accessToken, {
    select: 'id, role, is_active, branch_slug, permission_grants',
    authorize: (s) => [SUPER, ADMIN, ASSISTANT, TEAM_LEAD].includes(s.role),
    forbiddenMessage: 'Only Super Admin, Assistant Super Admin, Admin, or Team Lead may manage staff accounts.',
    hydrateBranches: true,
  })
  // ASA must hold people grant (defaults merge treats missing as true)
  if (staff.role === ASSISTANT) {
    const grants = staff.permission_grants || {}
    const peopleOk = grants.people !== false
    if (!peopleOk) {
      throw Object.assign(new Error('Your Assistant Super Admin account lacks the people grant.'), { status: 403 })
    }
  }
  return { user: { id: staff.id }, staff }
}

/**
 * @param {{ accessToken: string, body: object, siteOrigin: string }} args
 */
export async function provisionStaffAccount({ accessToken, body, siteOrigin }) {
  const admin = adminClient()
  const { staff: caller } = await assertStaffManagerCaller(admin, accessToken)

  const email = String(body.email || '').trim().toLowerCase()
  const fullName = String(body.full_name || '').trim()
  const role = String(body.role || '').trim()
  const phone = String(body.phone || '').trim() || null
  const username = normalizeUsername(body.username)
  if (phone) {
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 10) {
      throw Object.assign(new Error('Phone must have at least 10 digits.'), { status: 400 })
    }
  }
  let branchSlug = body.branch_slug ? String(body.branch_slug).trim().toLowerCase() : null
  const branchSlugs = Array.isArray(body.branch_slugs)
    ? body.branch_slugs.map((s) => String(s).trim().toLowerCase()).filter(Boolean)
    : branchSlug
      ? [branchSlug]
      : []
  const allowed = creatableRolesFor(caller.role, caller.permission_grants || {})

  if (!email || !email.includes('@')) throw Object.assign(new Error('Valid email is required.'), { status: 400 })
  if (!fullName) throw Object.assign(new Error('Full name is required.'), { status: 400 })
  if (!allowed.includes(role)) {
    throw Object.assign(new Error(`You cannot create role "${role}". Allowed: ${allowed.join(', ')}`), { status: 403 })
  }

  // Branch admins / TLs can only provision into their assigned branch(es)
  if (caller.role === ADMIN || caller.role === TEAM_LEAD) {
    const requestedSlugs = branchSlugs.length ? branchSlugs : branchSlug ? [branchSlug] : [null]
    const resolvedSlugs = [...new Set(requestedSlugs.map((s) => resolveScopedTargetBranch(caller, s)))]
    branchSlug = resolvedSlugs[0]
    branchSlugs.length = 0
    branchSlugs.push(...resolvedSlugs)
  }

  if (['admin', 'team_lead', 'staff', 'marketing', 'sales', 'detailer', 'video_editor'].includes(role) && !branchSlug && !branchSlugs.length) {
    throw Object.assign(new Error('Branch is required for this role.'), { status: 400 })
  }
  if (!branchSlug && branchSlugs.length) branchSlug = branchSlugs[0]

  const permissionGrants =
    role === ASSISTANT && body.permission_grants && typeof body.permission_grants === 'object'
      ? body.permission_grants
      : {}

  if (branchSlug) {
    const { data: branch } = await admin
      .from('branches')
      .select('slug, is_active, coming_soon, is_archived')
      .eq('slug', branchSlug)
      .eq('is_archived', false)
      .maybeSingle()
    if (!isStaffAssignableBranch(branch)) {
      throw Object.assign(new Error('Branch not found or not assignable (archived / inactive).'), { status: 400 })
    }
  }

  const redirectTo = `${String(siteOrigin || '').replace(/\/$/, '')}/operations/login`
  let authUser = null
  let createdAuth = false

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password: body.temporary_password?.trim() || randomTempPassword(),
    email_confirm: true,
    user_metadata: { full_name: fullName, role, phone, branch_slug: branchSlug },
  })

  if (createError) {
    // Existing email — look up and update password if temp provided
    let page = 1
    for (; ;) {
      const { data: listed, error: listError } = await admin.auth.admin.listUsers({ page, perPage: 100 })
      if (listError) throw listError
      authUser = listed.users.find((u) => (u.email || '').toLowerCase() === email) || null
      if (authUser || !listed.users.length || listed.users.length < 100) break
      page += 1
    }
    if (!authUser) throw Object.assign(new Error(createError.message), { status: 400 })
    if (body.temporary_password?.trim()) {
      await admin.auth.admin.updateUserById(authUser.id, { password: body.temporary_password.trim() })
    }
  } else {
    authUser = created.user
    createdAuth = true
  }

  const { error: profileError } = await admin.from('staff_profiles').upsert(
    {
      id: authUser.id,
      full_name: fullName,
      role,
      branch_slug: role === SUPER || role === ASSISTANT || role === 'operations_lead' ? null : branchSlug,
      phone,
      username,
      login_email: email,
      permission_grants: role === ASSISTANT ? permissionGrants : {},
      attendance_enabled:
        role === 'operations_lead' ? false : body.attendance_enabled !== false,
      geofence_enabled: body.geofence_enabled !== false,
      employment_type: body.employment_type === 'on_call' ? 'on_call' : 'permanent',
      is_active: true,
      is_archived: false,
      // Supervisor and reports-to: the Owner, or an assistant owner with rbac_edit (D-104).
      ...(caller.role === SUPER || (caller.role === ASSISTANT && caller.permission_grants?.rbac_edit === true)
        ? {
          is_supervisor: Boolean(body.is_supervisor),
          reports_to: body.reports_to && body.reports_to !== authUser.id ? String(body.reports_to) : null,
        }
        : {}),
    },
    { onConflict: 'id' },
  )
  if (profileError) throw Object.assign(new Error(profileError.message), { status: 400 })

  if (
    role === ADMIN ||
    role === 'team_lead' ||
    role === 'staff' ||
    role === 'marketing' ||
    role === 'sales' ||
    role === 'detailer' ||
    role === 'video_editor' ||
    role === 'investor'
  ) {
    const slugs = branchSlugs.length ? branchSlugs : branchSlug ? [branchSlug] : []
    await admin.from('staff_branch_assignments').delete().eq('staff_id', authUser.id)
    if (slugs.length) {
      const { error: assignErr } = await admin.from('staff_branch_assignments').insert(
        slugs.map((slug) => ({ staff_id: authUser.id, branch_slug: slug })),
      )
      if (assignErr) throw Object.assign(new Error(assignErr.message), { status: 400 })
    }
  } else if (role === ASSISTANT) {
    const grants = { branches_all: true, ...permissionGrants }
    await admin.from('staff_branch_assignments').delete().eq('staff_id', authUser.id)
    if (grants.branches_all === false) {
      const slugs = branchSlugs.length ? branchSlugs : branchSlug ? [branchSlug] : []
      if (!slugs.length) {
        throw Object.assign(new Error('Assign at least one branch when branches_all is off.'), { status: 400 })
      }
      const { error: assignErr } = await admin.from('staff_branch_assignments').insert(
        slugs.map((slug) => ({ staff_id: authUser.id, branch_slug: slug })),
      )
      if (assignErr) throw Object.assign(new Error(assignErr.message), { status: 400 })
    }
  }

  const { data: linkData } = await admin.auth.admin.generateLink({
    type: 'recovery',
    email,
    options: { redirectTo },
  })

  // D-155: nothing sends staff texts (SMS is for customer reminders), so an invite queued in sms_events
  // was never delivered and left a live set-password link sitting in a table. The Owner who created the
  // account gets the link back instead, and hands it over.

  return {
    user_id: authUser.id,
    email,
    role,
    branch_slug: branchSlug,
    created_auth: createdAuth,
    notified: false,
    set_password_link: body.temporary_password?.trim() ? null : linkData?.properties?.action_link || null,
  }
}

/**
 * Update crew profile + optional auth email/password (service role).
 * Body: { id, full_name?, phone?, username?, branch_slug?, email?, temporary_password? }
 */
export async function updateStaffAccount({ accessToken, body, siteOrigin }) {
  const admin = adminClient()
  const { staff: caller } = await assertStaffManagerCaller(admin, accessToken)
  const id = String(body.id || '').trim()
  if (!id) throw Object.assign(new Error('Staff id is required.'), { status: 400 })

  const { data: target, error: targetErr } = await admin
    .from('staff_profiles')
    .select('id, role, branch_slug, full_name, phone, username, login_email')
    .eq('id', id)
    .maybeSingle()
  if (targetErr) throw targetErr
  if (!target) throw Object.assign(new Error('Staff not found.'), { status: 404 })
  if (target.role === SUPER) throw Object.assign(new Error('Cannot edit Super Admin via this endpoint.'), { status: 403 })

  if (caller.role === TEAM_LEAD) {
    if (target.role !== 'staff') throw Object.assign(new Error('Team Lead may only edit staff.'), { status: 403 })
    const tlBranches = resolveManagerBranches(caller)
    if (!tlBranches.length || !target.branch_slug || !tlBranches.includes(target.branch_slug)) {
      throw Object.assign(new Error('Staff is outside your branch.'), { status: 403 })
    }
  }
  if (caller.role === ADMIN) {
    const callerBranches = resolveManagerBranches(caller)
    if (!callerBranches.length) throw Object.assign(new Error('Your admin account has no branch.'), { status: 403 })
    const directMatch = Boolean(target.branch_slug && callerBranches.includes(target.branch_slug))
    if (!directMatch) {
      const { data: assign } = await admin
        .from('staff_branch_assignments')
        .select('branch_slug')
        .eq('staff_id', id)
        .in('branch_slug', callerBranches)
        .limit(1)
        .maybeSingle()
      if (!assign) {
        throw Object.assign(new Error('Staff is outside your branch.'), { status: 403 })
      }
    }
  }

  const patch = { updated_at: new Date().toISOString() }
  if (body.full_name != null) {
    const name = String(body.full_name).trim()
    if (!name) throw Object.assign(new Error('Full name is required.'), { status: 400 })
    patch.full_name = name
  }
  if (body.phone !== undefined) {
    const phone = String(body.phone || '').trim() || null
    if (phone) {
      const digits = phone.replace(/\D/g, '')
      if (digits.length < 10) throw Object.assign(new Error('Phone must have at least 10 digits.'), { status: 400 })
    }
    patch.phone = phone
  }
  if (body.username !== undefined) {
    patch.username = normalizeUsername(body.username)
  }

  let branchSlug = body.branch_slug != null ? String(body.branch_slug).trim().toLowerCase() || null : undefined
  if (branchSlug !== undefined) {
    if (caller.role === TEAM_LEAD || caller.role === ADMIN) {
      branchSlug = resolveScopedTargetBranch(caller, branchSlug)
    }
    if (branchSlug) {
      const { data: branch } = await admin
        .from('branches')
        .select('slug, is_active, coming_soon, is_archived')
        .eq('slug', branchSlug)
        .eq('is_archived', false)
        .maybeSingle()
      if (!isStaffAssignableBranch(branch)) {
        throw Object.assign(new Error('Branch not found or not assignable (archived / inactive).'), { status: 400 })
      }
    }
    patch.branch_slug = branchSlug
  }

  const email = body.email != null ? String(body.email).trim().toLowerCase() : ''
  const password = body.temporary_password != null ? String(body.temporary_password).trim() : ''
  if (email || password) {
    const authPatch = {}
    if (email) {
      if (!email.includes('@')) throw Object.assign(new Error('Valid email is required.'), { status: 400 })
      authPatch.email = email
      patch.login_email = email
    }
    if (password) {
      if (password.length < 8) throw Object.assign(new Error('Password must be at least 8 characters.'), { status: 400 })
      authPatch.password = password
    }
    const { error: authErr } = await admin.auth.admin.updateUserById(id, authPatch)
    if (authErr) throw Object.assign(new Error(authErr.message), { status: 400 })
  }

  const { data, error } = await admin.from('staff_profiles').update(patch).eq('id', id).select().maybeSingle()
  if (error) throw Object.assign(new Error(error.message), { status: 400 })
  if (!data) throw Object.assign(new Error('Staff not found.'), { status: 404 })

  if (patch.branch_slug && SCOPED_STAFF_ASSIGNMENT_ROLES.includes(data.role)) {
    await admin.from('staff_branch_assignments').delete().eq('staff_id', id)
    await admin.from('staff_branch_assignments').insert({ staff_id: id, branch_slug: patch.branch_slug })
  }

  // B-017: "Reset sign-in". Same caller and branch checks as every other edit above, then a one-time
  // recovery link for the Owner to hand over. It changes nothing until the person uses it, and nothing is
  // texted or emailed from here.
  if (body.reset_link === true) {
    const { data: authUser } = await admin.auth.admin.getUserById(id)
    const loginEmail = authUser?.user?.email || target.login_email || ''
    let set_password_link = null
    if (loginEmail) {
      const redirectTo = `${String(siteOrigin || '').replace(/\/$/, '')}/operations/login`
      const { data: linkData } = await admin.auth.admin.generateLink({
        type: 'recovery',
        email: loginEmail,
        options: { redirectTo },
      })
      set_password_link = linkData?.properties?.action_link || null
    }
    return { ...data, set_password_link, reset_email: loginEmail || null }
  }

  return data
}

export async function handleProvisionStaffRequest(req, res, { siteOrigin, getBody, getAccessToken }) {
  try {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }
    if (req.method !== 'POST') {
      res.statusCode = 405
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: 'Method not allowed' }))
      return
    }
    const body = await getBody()
    const result = await provisionStaffAccount({
      accessToken: getAccessToken(),
      body,
      siteOrigin: siteOrigin || body.site_origin || 'http://localhost:5173',
    })
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(result))
  } catch (err) {
    res.statusCode = err.status || 500
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: err.message || String(err) }))
  }
}

export async function handleUpdateStaffRequest(req, res, { getBody, getAccessToken, siteOrigin }) {
  try {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }
    if (req.method !== 'POST') {
      res.statusCode = 405
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: 'Method not allowed' }))
      return
    }
    const body = await getBody()
    const result = await updateStaffAccount({ accessToken: getAccessToken(), body, siteOrigin })
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(result))
  } catch (err) {
    res.statusCode = err.status || 500
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: err.message || String(err) }))
  }
}

async function assertContentManagerCaller(admin, accessToken, { forEvents = false } = {}) {
  if (!accessToken) throw Object.assign(new Error('Unauthorized'), { status: 401 })
  const { data: userData, error: userError } = await admin.auth.getUser(accessToken)
  if (userError || !userData?.user) throw Object.assign(new Error('Unauthorized'), { status: 401 })

  const { data: staff, error } = await admin
    .from('staff_profiles')
    .select('id, role, full_name, login_email, is_active, permission_grants')
    .eq('id', userData.user.id)
    .eq('is_active', true)
    .maybeSingle()

  if (error) throw error
  if (!staff) throw Object.assign(new Error('Forbidden'), { status: 403 })

  const role = staff.role
  const grants = staff.permission_grants || {}
  // Role and grant only, never a name or email (D-056).
  const canContent =
    role === SUPER ||
    role === 'marketing' ||
    (role === ASSISTANT && grants.content !== false)

  const canEvents =
    canContent ||
    role === ADMIN ||
    role === 'operations_lead' ||
    (role === ASSISTANT && grants.planning_edit === true)

  if (forEvents ? !canEvents : !canContent) {
    throw Object.assign(
      new Error('Only the Owner, an assistant owner, or Marketing may manage site content.'),
      { status: 403 },
    )
  }

  return { user: userData.user, staff }
}

import { extractContentMeta, normalizeBlogTags } from '../src/lib/contentBlocks.js'

const BLOG_SELECT_COLS =
  'id, title, slug, excerpt, cover_url, author_label, status, is_published, published_at, content_blocks, created_at, updated_at, created_by'

export async function manageSiteContent({ accessToken, body }) {
  const admin = adminClient()
  const action = String(body?.action || '').trim()

  const formResultsResponse = await handleFormResultsAction({ admin, accessToken, action, body })
  if (formResultsResponse !== null) {
    return formResultsResponse
  }

  const forEvents = action.includes('event') || action === 'upload-media'
  const { user } = await assertContentManagerCaller(admin, accessToken, { forEvents })

  if (action === 'list-blogs') {
    const { data, error } = await admin
      .from('blogs')
      .select(BLOG_SELECT_COLS)
      .order('updated_at', { ascending: false })
      .limit(100)
    if (error) throw Object.assign(new Error(error.message), { status: 400 })
    return { data: data || [] }
  }

  if (action === 'save-blog') {
    const row = body?.row || {}
    const title = String(row.title || '').trim()
    if (!title) {
      throw Object.assign(new Error('Blog title is required.'), { status: 400 })
    }

    const rowId = typeof row.id === 'string' && row.id.trim() ? row.id.trim() : ''
    let existing = null
    if (rowId) {
      const { data: foundById } = await admin
        .from('blogs')
        .select('id, published_at, created_by')
        .eq('id', rowId)
        .maybeSingle()
      existing = foundById || null
    }

    const rawSlug = String(row.slug || '').trim()
    const cleanSlug =
      (rawSlug || title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || `post-${(rowId || crypto.randomUUID()).slice(0, 8)}`

    const { data: slugOwner } = await admin
      .from('blogs')
      .select('id, published_at, created_by')
      .eq('slug', cleanSlug)
      .maybeSingle()

    if (slugOwner && (!existing || slugOwner.id !== existing.id)) {
      if (!existing && row.adoptBySlug) {
        existing = slugOwner
      } else {
        throw Object.assign(
          new Error(`A blog post with URL slug "${cleanSlug}" already exists. Choose a different slug.`),
          { status: 409 },
        )
      }
    }

    const status = ['draft', 'scheduled', 'published', 'archived'].includes(row.status)
      ? row.status
      : row.is_published
        ? 'published'
        : 'draft'
    const isPublished = status === 'published'
    const targetId = existing?.id || rowId || crypto.randomUUID()
    const blocks = Array.isArray(row.content_blocks) ? row.content_blocks : []
    const meta = extractContentMeta({ ...row, content_blocks: blocks })
    const tags = normalizeBlogTags(Array.isArray(row.tags) && row.tags.length ? row.tags : meta.tags)

    const basePayload = {
      title,
      slug: cleanSlug,
      excerpt: String(row.excerpt || '').trim() || null,
      cover_url: String(row.cover_url || '').trim() || null,
      author_label: String(row.author_label || '').trim() || 'Hakum Auto Care',
      status,
      is_published: isPublished,
      published_at:
        status === 'published'
          ? row.published_at || existing?.published_at || new Date().toISOString()
          : status === 'scheduled'
            ? row.published_at || new Date(Date.now() + 3600_000).toISOString()
            : existing?.published_at || null,
      content_blocks: blocks,
      updated_at: new Date().toISOString(),
    }

    const payload = {
      ...basePayload,
      category: String(row.category || meta.category || 'Regional Authority Guide').trim(),
      region: String(row.region || meta.region || 'all').trim(),
      tags,
      seo_title: String(row.seo_title ?? meta.seo_title ?? '').trim() || null,
      seo_description: String(row.seo_description ?? meta.seo_description ?? '').trim() || null,
      seo_keywords: String(row.seo_keywords ?? meta.seo_keywords ?? '').trim() || null,
      ai_summary: String(row.ai_summary ?? meta.ai_summary ?? '').trim() || null,
      canonical_url: String(row.canonical_url ?? meta.canonical_url ?? '').trim() || null,
      og_image_url: String(row.og_image_url ?? meta.og_image_url ?? '').trim() || null,
      noindex: Boolean(row.noindex ?? meta.noindex ?? false),
      is_featured: Boolean(row.is_featured ?? meta.is_featured ?? false),
      read_minutes: Math.max(1, Math.min(240, Number(row.read_minutes || meta.read_minutes) || 4)),
    }

    const writeAdmin = (p) =>
      existing
        ? admin.from('blogs').update(p).eq('id', targetId).select(BLOG_SELECT_COLS).maybeSingle()
        : admin
          .from('blogs')
          .insert({ id: targetId, ...p, created_by: user.id })
          .select(BLOG_SELECT_COLS)
          .maybeSingle()

    let { data, error } = await writeAdmin(payload)
    if (error && /column .* does not exist|schema cache/i.test(error.message || '')) {
      ; ({ data, error } = await writeAdmin(basePayload))
    }
    if (error) throw Object.assign(new Error(error.message), { status: 400 })

    // Optional IndexNow ping when INDEXNOW_KEY is configured and post is public.
    const indexNowKey = String(process.env.INDEXNOW_KEY || '').trim()
    if (indexNowKey && status === 'published' && !payload.noindex) {
      fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          host: 'www.hakumautocare.com',
          key: indexNowKey,
          keyLocation: 'https://www.hakumautocare.com/api/seo?operation=indexnow-key',
          urlList: [
            `https://www.hakumautocare.com/blog/${cleanSlug}`,
            'https://www.hakumautocare.com/blog',
          ],
        }),
      }).catch(() => { })
    }

    return { data }
  }

  if (action === 'delete-blog') {
    const id = body?.id
    const slug = body?.slug
    if (!id && !slug) throw Object.assign(new Error('Blog id or slug is required.'), { status: 400 })
    let q = admin.from('blogs').delete()
    q = id ? q.eq('id', id) : q.eq('slug', slug)
    const { error } = await q
    if (error) throw Object.assign(new Error(error.message), { status: 400 })
    return { ok: true }
  }

  if (action === 'list-events') {
    const { data, error } = await admin
      .from('events')
      .select('id, title, description, branch, starts_at, ends_at, is_published, is_date_tba, slug, form_id, banner_url, content_blocks, ops_forms!form_id ( id, name, slug, public_enabled, status )')
      .order('starts_at', { ascending: false })
      .limit(80)
    if (error) throw Object.assign(new Error(error.message), { status: 400 })
    return { data: data || [] }
  }

  if (action === 'save-event') {
    const row = body?.row || {}
    const title = String(row.title || '').trim()
    if (!title) {
      throw Object.assign(new Error('Event title is required.'), { status: 400 })
    }

    const rowId = typeof row.id === 'string' && row.id.trim() ? row.id.trim() : ''
    let existing = null
    if (rowId) {
      const { data: foundById } = await admin.from('events').select('id').eq('id', rowId).maybeSingle()
      existing = foundById || null
    }

    const rawSlug = String(row.slug || '').trim()
    const cleanSlug =
      (rawSlug || title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || `event-${(rowId || crypto.randomUUID()).slice(0, 8)}`

    const { data: slugOwner } = await admin
      .from('events')
      .select('id')
      .eq('slug', cleanSlug)
      .maybeSingle()

    if (slugOwner && (!existing || slugOwner.id !== existing.id)) {
      throw Object.assign(
        new Error(`An event with URL slug "${cleanSlug}" already exists. Choose a different slug.`),
        { status: 409 },
      )
    }

    const targetId = existing?.id || rowId || crypto.randomUUID()
    const payload = {
      title,
      slug: cleanSlug,
      description: String(row.description || '').trim() || null,
      branch: String(row.branch || '').trim() || null,
      starts_at: row.starts_at || new Date().toISOString(),
      ends_at: row.ends_at || null,
      banner_url: String(row.banner_url || '').trim() || null,
      is_published: Boolean(row.is_published),
      is_date_tba: Boolean(row.is_date_tba),
      form_id: row.form_id || null,
      content_blocks: Array.isArray(row.content_blocks) ? row.content_blocks : [],
      updated_at: new Date().toISOString(),
    }

    const mutation = existing
      ? admin
        .from('events')
        .update(payload)
        .eq('id', targetId)
        .select('id, title, description, branch, starts_at, ends_at, is_published, is_date_tba, slug, form_id, banner_url, content_blocks, ops_forms!form_id ( id, name, slug, public_enabled, status )')
        .maybeSingle()
      : admin
        .from('events')
        .insert({ id: targetId, ...payload })
        .select('id, title, description, branch, starts_at, ends_at, is_published, is_date_tba, slug, form_id, banner_url, content_blocks, ops_forms!form_id ( id, name, slug, public_enabled, status )')
        .maybeSingle()

    const { data, error } = await mutation
    if (error) throw Object.assign(new Error(error.message), { status: 400 })
    return { data }
  }

  if (action === 'delete-event') {
    const id = body?.id
    if (!id) throw Object.assign(new Error('Event id is required.'), { status: 400 })
    const { error } = await admin.from('events').delete().eq('id', id)
    if (error) throw Object.assign(new Error(error.message), { status: 400 })
    return { ok: true }
  }

  if (action === 'upload-media') {
    const fileName = String(body?.fileName || 'photo.jpg')
    const contentType = String(body?.contentType || 'image/jpeg')
    const base64 = String(body?.base64 || '')
    if (!base64) throw Object.assign(new Error('Missing file payload.'), { status: 400 })
    const ext = fileName.split('.').pop()?.toLowerCase()?.replace(/[^a-z0-9]/g, '') || 'jpg'
    const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
    const buffer = Buffer.from(base64, 'base64')
    const { error: upErr } = await admin.storage.from('content-media').upload(path, buffer, {
      cacheControl: '3600',
      upsert: false,
      contentType,
    })
    if (upErr) throw Object.assign(new Error(upErr.message), { status: 400 })
    const { data } = admin.storage.from('content-media').getPublicUrl(path)
    return { publicUrl: data?.publicUrl || '' }
  }

  throw Object.assign(new Error(`Unknown content action: ${action}`), { status: 400 })
}

export async function handleManageContentRequest(req, res, { getBody, getAccessToken }) {
  try {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }
    if (req.method !== 'POST') {
      res.statusCode = 405
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: 'Method not allowed' }))
      return
    }
    const body = await getBody()
    const result = await manageSiteContent({ accessToken: getAccessToken(), body })
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(result))
  } catch (err) {
    res.statusCode = err.status || 500
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: err.message || String(err) }))
  }
}
