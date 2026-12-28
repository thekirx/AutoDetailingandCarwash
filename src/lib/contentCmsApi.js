import { supabase } from '@/lib/supabase'
import {
  attachContentMeta,
  emptyBlock,
  estimateReadingStats,
  extractContentMeta,
  normalizeBlogTags,
  normalizeBlocks,
  slugifyContentTitle,
} from '@/lib/contentBlocks'
import { slugifyEventTitle } from '@/lib/planningPart6'
import { findBuiltInBlogPost } from '@/lib/seoLocalGuides'
import { checkedWrite } from './checkedWrite'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export const BLOG_SELECT_COLS =
  'id, title, slug, excerpt, cover_url, author_label, status, is_published, published_at, content_blocks, created_at, updated_at, created_by'
const EVENT_SELECT_COLS =
  'id, title, description, branch, starts_at, ends_at, is_published, is_date_tba, slug, form_id, banner_url, content_blocks, created_at, updated_at'

export function isValidUuid(id) {
  return UUID_RE.test(String(id || '').trim())
}

async function callManageContentApi(body) {
  const { data: sessionData } = await supabase.auth.getSession()
  const token = sessionData?.session?.access_token
  if (!token) throw new Error('Please sign in to manage site content.')
  const resp = await fetch('/api/staff?operation=manage-content', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })
  const json = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    throw new Error(json?.error || `Content operation failed (${resp.status})`)
  }
  return json
}

export function createEmptyBlogDraft() {
  return {
    id: null,
    title: '',
    slug: '',
    excerpt: '',
    cover_url: '/branding/hakum-lw-blue.png',
    author_label: 'Hakum Auto Care',
    status: 'draft',
    is_published: false,
    published_at: new Date().toISOString(),
    category: 'Regional Authority Guide',
    region: 'all',
    tags: [],
    ai_summary: '',
    seo_title: '',
    seo_description: '',
    seo_keywords: '',
    canonical_url: '',
    og_image_url: '',
    noindex: false,
    read_minutes: 4,
    is_featured: false,
    content_blocks: [emptyBlock('heading'), emptyBlock('paragraph')],
  }
}

export function prepareBlogForEditor(post = {}) {
  if (!post || !post.title) return createEmptyBlogDraft()
  const meta = extractContentMeta(post)
  const blocks = normalizeBlocks(post.content_blocks)
  return {
    id: isValidUuid(post.id) ? post.id : null,
    slug: post.slug || '',
    title: post.title || '',
    excerpt: post.excerpt || '',
    cover_url: post.cover_url || '/branding/hakum-lw-blue.png',
    author_label: post.author_label || 'Hakum Auto Care',
    status: post.status || (post.is_published ? 'published' : 'draft'),
    is_published: Boolean(post.is_published ?? post.status === 'published'),
    published_at: post.published_at || new Date().toISOString(),
    category: meta.category || 'Regional Authority Guide',
    region: meta.region || 'all',
    tags: meta.tags || [],
    ai_summary: meta.ai_summary || post.excerpt || '',
    seo_title: meta.seo_title || '',
    seo_description: meta.seo_description || '',
    seo_keywords: meta.seo_keywords || '',
    canonical_url: meta.canonical_url || '',
    og_image_url: meta.og_image_url || '',
    noindex: Boolean(meta.noindex),
    read_minutes: meta.read_minutes || estimateReadingStats(blocks, post.title, post.excerpt).readMinutes,
    is_featured: Boolean(meta.is_featured),
    is_builtin_guide: Boolean(post.is_builtin_guide && !isValidUuid(post.id)),
    content_blocks: blocks.length ? blocks : [emptyBlock('paragraph')],
  }
}

export function createEmptyEventDraft(defaultBranch = '') {
  const now = new Date()
  now.setMinutes(0, 0, 0)
  now.setHours(now.getHours() + 24)
  return {
    id: null,
    title: '',
    slug: '',
    description: '',
    branch: defaultBranch || '',
    starts_at: toLocalDatetimeInput(now.toISOString()),
    ends_at: '',
    banner_url: '/content/events-stay-tuned.webp',
    is_published: false,
    is_date_tba: false,
    form_id: '',
    content_blocks: [emptyBlock('heading'), emptyBlock('paragraph')],
  }
}

export function prepareEventForEditor(ev = {}, defaultBranch = '') {
  if (!ev || !ev.title) return createEmptyEventDraft(defaultBranch)
  const blocks = normalizeBlocks(ev.content_blocks)
  return {
    id: isValidUuid(ev.id) ? ev.id : null,
    title: ev.title || '',
    slug: ev.slug || '',
    description: ev.description || '',
    branch: ev.branch || '',
    starts_at: toLocalDatetimeInput(ev.starts_at),
    ends_at: toLocalDatetimeInput(ev.ends_at),
    banner_url: ev.banner_url || '/content/events-stay-tuned.webp',
    is_published: Boolean(ev.is_published),
    is_date_tba: Boolean(ev.is_date_tba),
    form_id: ev.form_id || '',
    content_blocks: blocks,
  }
}

export function toLocalDatetimeInput(iso) {
  if (!iso) return ''
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(iso))) return String(iso)
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export async function fetchAllCmsBlogs() {
  const { data, error } = await supabase
    .from('blogs')
    .select(BLOG_SELECT_COLS)
    .order('updated_at', { ascending: false })
    .limit(100)
  if (!error && Array.isArray(data)) {
    return data
  }
  try {
    const res = await callManageContentApi({ action: 'list-blogs' })
    return res.data || []
  } catch {
    return data || []
  }
}

export async function fetchAllCmsEvents() {
  const { data, error } = await supabase
    .from('events')
    .select('id, title, description, branch, starts_at, ends_at, is_published, is_date_tba, slug, form_id, banner_url, content_blocks, ops_forms!form_id ( id, name, slug, public_enabled, status )')
    .order('starts_at', { ascending: false })
    .limit(80)
  if (!error && Array.isArray(data)) {
    return data
  }
  try {
    const res = await callManageContentApi({ action: 'list-events' })
    return res.data || []
  } catch {
    return data || []
  }
}

export async function saveCmsBlog(editorState, profileOrOptions = null) {
  const title = String(editorState?.title || '').trim()
  if (!title) throw new Error('Blog title is required.')

  const isPublishOpt = typeof profileOrOptions?.publish === 'boolean'
  const profile = isPublishOpt ? null : profileOrOptions

  const tags = normalizeBlogTags(editorState.tags)
  const stats = estimateReadingStats(editorState.content_blocks, title, editorState.excerpt)
  const readMinutes = Math.max(1, Math.min(240, Number(editorState.read_minutes) || stats.readMinutes))
  const blocksWithMeta = attachContentMeta(editorState.content_blocks, {
    category: editorState.category || 'Regional Authority Guide',
    region: editorState.region || 'all',
    tags,
    ai_summary: editorState.ai_summary || editorState.excerpt || '',
    seo_title: editorState.seo_title || '',
    seo_description: editorState.seo_description || '',
    seo_keywords: editorState.seo_keywords || '',
    canonical_url: editorState.canonical_url || '',
    og_image_url: editorState.og_image_url || '',
    noindex: Boolean(editorState.noindex),
    read_minutes: readMinutes,
    is_featured: Boolean(editorState.is_featured),
    template_key: editorState.template_key || '',
  })

  let existingId = isValidUuid(editorState.id) ? editorState.id : null
  const rawSlug = String(editorState.slug || '').trim()
  const normalizedRawSlug = rawSlug
    ? rawSlug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    : ''
  const id = existingId || crypto.randomUUID()
  const slug = normalizedRawSlug || slugifyContentTitle(title, id)

  if (!existingId && slug) {
    const { data: existingBySlug } = await supabase
      .from('blogs')
      .select('id')
      .eq('slug', slug)
      .maybeSingle()
    if (existingBySlug?.id) {
      if (editorState.is_builtin_guide || editorState.id === slug) {
        existingId = existingBySlug.id
      } else {
        throw new Error(`URL slug "${slug}" is already used by another blog post. Choose a different slug.`)
      }
    }
  } else if (existingId && slug) {
    const { data: slugConflict } = await supabase
      .from('blogs')
      .select('id')
      .eq('slug', slug)
      .neq('id', existingId)
      .maybeSingle()
    if (slugConflict?.id) {
      throw new Error(`URL slug "${slug}" is already used by another blog post. Choose a different slug.`)
    }
  }

  const finalId = existingId || id
  const status =
    editorState.status === 'archived'
      ? 'archived'
      : isPublishOpt
        ? profileOrOptions.publish
          ? 'published'
          : 'draft'
        : ['draft', 'scheduled', 'published', 'archived'].includes(editorState.status)
          ? editorState.status
          : editorState.is_published
            ? 'published'
            : 'draft'
  const published = status === 'published'

  const baseRow = {
    id: finalId,
    title,
    slug,
    excerpt: String(editorState.excerpt || '').trim() || null,
    cover_url: String(editorState.cover_url || '').trim() || null,
    author_label: String(editorState.author_label || '').trim() || 'Hakum Auto Care',
    status,
    is_published: published,
    published_at:
      status === 'published'
        ? editorState.published_at
          ? new Date(editorState.published_at).toISOString()
          : new Date().toISOString()
        : status === 'scheduled'
          ? editorState.published_at
            ? new Date(editorState.published_at).toISOString()
            : new Date(Date.now() + 3600_000).toISOString()
          : editorState.published_at || null,
    content_blocks: blocksWithMeta,
    updated_at: new Date().toISOString(),
  }

  const row = {
    ...baseRow,
    category: String(editorState.category || 'Regional Authority Guide').trim(),
    region: String(editorState.region || 'all').trim(),
    tags,
    seo_title: String(editorState.seo_title || '').trim() || null,
    seo_description: String(editorState.seo_description || '').trim() || null,
    seo_keywords: String(editorState.seo_keywords || '').trim() || null,
    ai_summary: String(editorState.ai_summary || '').trim() || null,
    canonical_url: String(editorState.canonical_url || '').trim() || null,
    og_image_url: String(editorState.og_image_url || '').trim() || null,
    noindex: Boolean(editorState.noindex),
    is_featured: Boolean(editorState.is_featured),
    read_minutes: readMinutes,
  }

  const writeDirect = (payload) =>
    existingId
      ? supabase.from('blogs').update(payload).eq('id', existingId).select(BLOG_SELECT_COLS).maybeSingle()
      : supabase
        .from('blogs')
        .insert({ ...payload, created_by: profile?.id || null })
        .select(BLOG_SELECT_COLS)
        .maybeSingle()

  let { data, error } = await writeDirect(row)
  if (error && /column .* does not exist|schema cache/i.test(error.message || '')) {
    ; ({ data, error } = await writeDirect(baseRow))
  }
  if (!error) {
    const saved = data || row
    clearAutosaveDraft('blog', existingId || slug || 'new')
    clearAutosaveDraft('blog', 'new')
    return { ...saved, ok: true, data: saved }
  }

  // Fallback to authenticated server endpoint
  const res = await callManageContentApi({
    action: 'save-blog',
    row: { ...row, adoptBySlug: Boolean(editorState.is_builtin_guide) },
  })
  const saved = res.data || row
  clearAutosaveDraft('blog', existingId || slug || 'new')
  clearAutosaveDraft('blog', 'new')
  return { ...saved, ok: true, data: saved }
}

export async function deleteCmsBlog(postOrId, profile = null) {
  const isStringArg = typeof postOrId === 'string'
  const rawId = isStringArg ? postOrId : postOrId?.id
  const id = isValidUuid(rawId) ? rawId : null
  const slug = isStringArg ? (id ? '' : postOrId.trim()) : String(postOrId?.slug || '').trim()
  const isBuiltIn = Boolean(slug && findBuiltInBlogPost(slug))

  // Keep built-in SEO guides archived in the DB so they stay hidden instead of resurrecting from code defaults.
  if (isBuiltIn) {
    const builtIn = findBuiltInBlogPost(slug)
    return saveCmsBlog(
      {
        ...builtIn,
        ...(id ? { id } : {}),
        slug,
        status: 'archived',
        is_published: false,
      },
      profile,
    )
  }

  if (id) {
    const { error } = await checkedWrite(supabase.from('blogs').delete().eq('id', id))
    if (!error) return { ok: true }
  }

  const res = await callManageContentApi({ action: 'delete-blog', id, slug })
  return { ...res, ok: true }
}

export async function saveCmsEvent(editorState, options = null) {
  const title = String(editorState?.title || '').trim()
  if (!title) throw new Error('Event title is required.')
  if (!editorState?.starts_at && !editorState?.is_date_tba) {
    throw new Error('Event start date/time is required (or mark Date TBA).')
  }

  const existingId = isValidUuid(editorState.id) ? editorState.id : null
  const id = existingId || crypto.randomUUID()
  const rawSlug = String(editorState.slug || '').trim()
  const normalizedRawSlug = rawSlug
    ? rawSlug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    : ''
  const slug = normalizedRawSlug || slugifyEventTitle(title, id)

  if (!existingId && slug) {
    const { data: slugConflict } = await supabase.from('events').select('id').eq('slug', slug).maybeSingle()
    if (slugConflict?.id) {
      throw new Error(`URL slug "${slug}" is already used by another event. Choose a different slug.`)
    }
  } else if (existingId && slug) {
    const { data: slugConflict } = await supabase
      .from('events')
      .select('id')
      .eq('slug', slug)
      .neq('id', existingId)
      .maybeSingle()
    if (slugConflict?.id) {
      throw new Error(`URL slug "${slug}" is already used by another event. Choose a different slug.`)
    }
  }
  const startsIso = editorState.starts_at
    ? new Date(editorState.starts_at).toISOString()
    : new Date().toISOString()
  const endsIso = editorState.ends_at ? new Date(editorState.ends_at).toISOString() : null
  const published =
    typeof options?.publish === 'boolean' ? options.publish : Boolean(editorState.is_published)

  const row = {
    id,
    title,
    slug,
    description: String(editorState.description || '').trim() || null,
    branch: String(editorState.branch || '').trim() || null,
    starts_at: startsIso,
    ends_at: endsIso,
    banner_url: String(editorState.banner_url || '').trim() || null,
    is_published: published,
    is_date_tba: Boolean(editorState.is_date_tba),
    form_id: editorState.form_id || null,
    content_blocks: normalizeBlocks(editorState.content_blocks),
    updated_at: new Date().toISOString(),
  }

  const query = existingId
    ? supabase.from('events').update(row).eq('id', existingId).select(EVENT_SELECT_COLS).maybeSingle()
    : supabase.from('events').insert(row).select(EVENT_SELECT_COLS).maybeSingle()

  const { data, error } = await query
  if (!error) {
    const saved = data || row
    clearAutosaveDraft('event', existingId || slug || 'new')
    clearAutosaveDraft('event', 'new')
    return { ...saved, ok: true, data: saved }
  }

  const res = await callManageContentApi({ action: 'save-event', row })
  const saved = res.data || row
  clearAutosaveDraft('event', existingId || slug || 'new')
  clearAutosaveDraft('event', 'new')
  return { ...saved, ok: true, data: saved }
}

export async function deleteCmsEvent(id) {
  if (!id) throw new Error('Event ID is required.')
  const { error } = await checkedWrite(supabase.from('events').delete().eq('id', id))
  if (!error) return { ok: true }
  const res = await callManageContentApi({ action: 'delete-event', id })
  return { ...res, ok: true }
}

// ── LocalStorage Autosave Helpers ──────────────────────────────────────────
function autosaveStorageKey(kind, key) {
  return `hakum_cms_autosave_${kind}_${key || 'new'}`
}

export function writeAutosaveDraft(kind, key, data) {
  if (typeof window === 'undefined' || !window.localStorage) return null
  try {
    const savedAt = new Date().toISOString()
    const payload = { savedAt, data }
    window.localStorage.setItem(autosaveStorageKey(kind, key), JSON.stringify(payload))
    return savedAt
  } catch {
    return null
  }
}

export function readAutosaveDraft(kind, key) {
  if (typeof window === 'undefined' || !window.localStorage) return null
  try {
    const raw = window.localStorage.getItem(autosaveStorageKey(kind, key))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.data) return null
    return parsed
  } catch {
    return null
  }
}

export function clearAutosaveDraft(kind, key) {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.removeItem(autosaveStorageKey(kind, key))
  } catch {
    // ignore
  }
}

