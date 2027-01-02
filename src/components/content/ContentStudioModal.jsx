import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  Columns2,
  Eye,
  FileText,
  Globe,
  Laptop,
  Loader2,
  Maximize2,
  Minimize2,
  PenLine,
  RotateCcw,
  Save,
  Send,
  Settings2,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
} from 'lucide-react'
import BlogArticlePreview from '@/components/content/BlogArticlePreview'
import ContentBlockEditor, { MediaDropzoneField } from '@/components/content/ContentBlockEditor'
import ContentBlockRenderer from '@/components/content/ContentBlockRenderer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import ConfirmDialog from '@/components/ops/ConfirmDialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NamedSelect } from '@/components/ui/named-select'
import { Textarea } from '@/components/ui/textarea'
import {
  BLOG_CATEGORY_OPTIONS,
  BLOG_POST_TEMPLATES,
  BLOG_REGION_OPTIONS,
  estimateReadingStats,
  normalizeBlogTags,
  normalizeBlocks,
  slugifyContentTitle,
} from '@/lib/contentBlocks'
import { analyzeContentSeo } from '@/lib/contentAnalyzer'
import { slugifyEventTitle } from '@/lib/planningPart6'
import {
  clearAutosaveDraft,
  deleteCmsBlog,
  deleteCmsEvent,
  readAutosaveDraft,
  saveCmsBlog,
  saveCmsEvent,
  toLocalDatetimeInput,
  writeAutosaveDraft,
} from '@/lib/contentCmsApi'
import { toast } from 'sonner'

/**
 * WordPress-style interactive Content Studio for both Blog Posts and Events.
 * Includes:
 * - Write / Split View / Live Preview modes
 * - Responsive Desktop / Tablet / Mobile preview switcher
 * - Real-time localStorage autosave + 1-click draft recovery
 * - Drag-and-drop photo upload + Media Library picker
 * - One-click Save Draft, Publish Now, and Delete actions
 */
export default function ContentStudioModal({
  open,
  onOpenChange,
  kind = 'blog', // 'blog' | 'event'
  initialValue = null,
  initialViewMode = 'write',
  initialFullscreen = false,
  profile = null,
  forms = [],
  branchOptions = [],
  onSaved,
  onDeleted,
}) {
  const [draft, setDraft] = useState(initialValue)
  const [viewMode, setViewMode] = useState(initialViewMode) // 'write' | 'split' | 'preview'
  const [viewport, setViewport] = useState('desktop') // 'desktop' | 'tablet' | 'mobile'
  const [isFullscreen, setIsFullscreen] = useState(Boolean(initialFullscreen))
  const [showSettings, setShowSettings] = useState(true)
  const [saving, setSaving] = useState(false)
  const [autosaveInfo, setAutosaveInfo] = useState({ status: 'idle', time: '' })
  const [recoverableDraft, setRecoverableDraft] = useState(null)
  const [tagInput, setTagInput] = useState('')
  const [showAdvancedSeo, setShowAdvancedSeo] = useState(false)
  const [pendingTemplate, setPendingTemplate] = useState(null)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const dirtyRef = useRef(false)

  const draftKey = useMemo(() => {
    if (!initialValue) return 'new'
    return initialValue.id || initialValue.slug || 'new'
  }, [initialValue])

  useEffect(() => {
    if (!open || !initialValue) return
    setDraft(initialValue)
    setViewMode(initialViewMode || 'write')
    setIsFullscreen(Boolean(initialFullscreen))
    dirtyRef.current = false
    setAutosaveInfo({ status: 'idle', time: '' })
    const saved = readAutosaveDraft(kind, initialValue.id || initialValue.slug || 'new')
    if (saved?.data && saved.data.title && saved.data.title !== initialValue.title) {
      setRecoverableDraft(saved)
    } else if (saved?.data && !initialValue.id && !initialValue.title) {
      setRecoverableDraft(saved)
    } else {
      setRecoverableDraft(null)
    }
  }, [open, initialValue, initialViewMode, initialFullscreen, kind])

  // Real-time debounced autosave
  useEffect(() => {
    if (!open || !draft || !dirtyRef.current) return undefined
    setAutosaveInfo((prev) => ({ ...prev, status: 'saving' }))
    const timer = setTimeout(() => {
      const iso = writeAutosaveDraft(kind, draftKey, draft)
      if (iso) {
        const formatted = new Date(iso).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
        setAutosaveInfo({ status: 'saved', time: formatted })
      }
    }, 1000)
    return () => clearTimeout(timer)
  }, [open, draft, kind, draftKey])

  function updateDraft(patch) {
    dirtyRef.current = true
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev))
  }

  const formsById = useMemo(() => {
    const map = {}
    for (const f of forms) map[f.id] = f
    return map
  }, [forms])

  const stats = useMemo(
    () =>
      estimateReadingStats(
        draft?.content_blocks || [],
        draft?.title || '',
        kind === 'blog' ? draft?.excerpt || '' : draft?.description || '',
      ),
    [draft?.content_blocks, draft?.title, draft?.excerpt, draft?.description, kind],
  )

  const isBlog = kind === 'blog'
  const seoReport = useMemo(
    () => (isBlog && draft ? analyzeContentSeo(draft) : null),
    [isBlog, draft],
  )

  if (!draft) return null

  const isPublished = isBlog ? draft.status === 'published' || draft.is_published : Boolean(draft.is_published)
  const isScheduled = isBlog && draft.status === 'scheduled'
  const previewSlug =
    draft.slug ||
    (isBlog
      ? slugifyContentTitle(draft.title || 'new-post')
      : slugifyEventTitle(draft.title || 'new-event'))

  function commitBlogTemplate(tpl) {
    updateDraft({
      template_key: tpl.key,
      category: tpl.category || draft.category,
      tags: normalizeBlogTags([...(Array.isArray(draft.tags) ? draft.tags : []), ...(tpl.tags || [])]),
      content_blocks: normalizeBlocks(tpl.blocks),
    })
    toast.success(`Applied "${tpl.label}" article format`)
  }

  function applyBlogTemplate(tpl) {
    if (!tpl) return
    const hasCustomContent = normalizeBlocks(draft.content_blocks).some(
      (b) => String(b.text || '').trim() || String(b.url || '').trim(),
    )
    if (hasCustomContent) {
      setPendingTemplate(tpl)
      return
    }
    commitBlogTemplate(tpl)
  }

  function addTagsFromInput(rawVal) {
    const incoming = normalizeBlogTags(rawVal)
    if (!incoming.length) return
    updateDraft({
      tags: normalizeBlogTags([...(Array.isArray(draft.tags) ? draft.tags : []), ...incoming]),
    })
    setTagInput('')
  }

  async function persistWithStatus(targetStatus) {
    const nextDraft = { ...draft }
    if (isBlog) {
      if (targetStatus === 'published') {
        nextDraft.status = 'published'
        nextDraft.is_published = true
      } else if (targetStatus === 'scheduled') {
        if (!nextDraft.published_at || Number.isNaN(Date.parse(nextDraft.published_at))) {
          toast.error('Pick a scheduled publish date and time first.')
          return
        }
        nextDraft.status = 'scheduled'
        nextDraft.is_published = false
      } else if (targetStatus === 'draft') {
        nextDraft.status = 'draft'
        nextDraft.is_published = false
      }
    } else if (targetStatus === 'published') {
      nextDraft.is_published = true
    } else if (targetStatus === 'draft') {
      nextDraft.is_published = false
    }

    setSaving(true)
    try {
      const saved = isBlog
        ? await saveCmsBlog(nextDraft, profile)
        : await saveCmsEvent(nextDraft)
      clearAutosaveDraft(kind, draftKey)
      dirtyRef.current = false
      toast.success(
        targetStatus === 'published'
          ? `${isBlog ? 'Blog post' : 'Event'} published live!`
          : targetStatus === 'scheduled'
            ? 'Blog post scheduled!'
            : targetStatus === 'draft'
              ? `${isBlog ? 'Blog' : 'Event'} saved as draft`
              : `${isBlog ? 'Blog' : 'Event'} saved`,
      )
      onSaved?.(saved)
      onOpenChange?.(false)
    } catch (err) {
      toast.error(err?.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  function handleDelete() {
    setDeleteConfirmOpen(true)
  }

  async function confirmDeleteContent() {
    setSaving(true)
    try {
      if (isBlog) await deleteCmsBlog(draft, profile)
      else await deleteCmsEvent(draft.id)
      clearAutosaveDraft(kind, draftKey)
      toast.success(`${isBlog ? 'Blog post' : 'Event'} deleted`)
      setDeleteConfirmOpen(false)
      onDeleted?.(draft)
      onOpenChange?.(false)
    } catch (err) {
      toast.error(err?.message || 'Delete failed')
    } finally {
      setSaving(false)
    }
  }

  const previewWidthClass =
    viewport === 'mobile'
      ? 'mx-auto w-full max-w-[390px]'
      : viewport === 'tablet'
        ? 'mx-auto w-full max-w-[768px]'
        : 'w-full'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={
          isFullscreen
            ? 'fixed inset-0 top-0 left-0 z-50 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col overflow-hidden rounded-none border-0 p-0 sm:max-w-none'
            : 'flex max-h-[95vh] w-[96vw] flex-col overflow-hidden p-0 sm:max-w-6xl'
        }
      >
        {/* Top WordPress Studio Command Bar */}
        <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/95 px-4 py-3 backdrop-blur">
          <DialogHeader className="space-y-0.5 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="text-base font-semibold sm:text-lg">
                {draft.id || draft.is_builtin_guide
                  ? `Edit ${isBlog ? 'Blog Post' : 'Event'}`
                  : `New ${isBlog ? 'Blog Post' : 'Event'}`}
              </DialogTitle>
              <Badge variant={isPublished ? 'default' : 'secondary'}>
                {isPublished ? 'Published' : isBlog ? draft.status || 'Draft' : 'Draft'}
              </Badge>
              {draft.is_builtin_guide && (
                <Badge variant="outline" className="text-[11px]">
                  Regional SEO Guide
                </Badge>
              )}
            </div>
            <DialogDescription className="flex flex-wrap items-center gap-3 text-xs">
              <span>
                {stats.words} words · {stats.blockCount} blocks · ~{stats.readMinutes} min read
              </span>
              {autosaveInfo.status === 'saving' && (
                <span className="inline-flex items-center gap-1 text-amber-500">
                  <Clock className="size-3 animate-spin" /> Autosaving draft…
                </span>
              )}
              {autosaveInfo.status === 'saved' && (
                <span className="inline-flex items-center gap-1 text-emerald-500">
                  <CheckCircle2 className="size-3" /> Draft autosaved {autosaveInfo.time}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          {/* View Mode & Viewport Switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('write')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  viewMode === 'write'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <PenLine className="size-3.5" /> Write
              </button>
              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={`hidden cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition lg:inline-flex ${
                  viewMode === 'split'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Columns2 className="size-3.5" /> Split View
              </button>
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  viewMode === 'preview'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Eye className="size-3.5" /> Preview
              </button>
            </div>

            {(viewMode === 'preview' || viewMode === 'split') && (
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewport('desktop')}
                  title="Desktop preview"
                  className={`cursor-pointer rounded-md p-1.5 text-xs ${
                    viewport === 'desktop' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
                  }`}
                >
                  <Laptop className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewport('tablet')}
                  title="Tablet preview (768px)"
                  className={`cursor-pointer rounded-md p-1.5 text-xs ${
                    viewport === 'tablet' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
                  }`}
                >
                  <Tablet className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewport('mobile')}
                  title="Mobile preview (375px)"
                  className={`cursor-pointer rounded-md p-1.5 text-xs ${
                    viewport === 'mobile' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
                  }`}
                >
                  <Smartphone className="size-3.5" />
                </button>
              </div>
            )}

            <Button
              type="button"
              size="sm"
              variant={showSettings ? 'secondary' : 'outline'}
              className="h-8 cursor-pointer text-xs"
              onClick={() => setShowSettings((s) => !s)}
            >
              <Settings2 className="mr-1 size-3.5" />
              Settings
            </Button>

            <Button
              type="button"
              size="sm"
              variant={isFullscreen ? 'default' : 'outline'}
              className="h-8 cursor-pointer text-xs"
              onClick={() => setIsFullscreen((f) => !f)}
              title={isFullscreen ? 'Exit Full Screen Studio' : 'Expand Full Screen Studio'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="mr-1 size-3.5" /> Exit Full Screen
                </>
              ) : (
                <>
                  <Maximize2 className="mr-1 size-3.5" /> Full Screen
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Unsaved Draft Recovery Banner */}
        {recoverableDraft && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs">
            <span className="font-medium text-foreground">
              Unsaved local draft found (&ldquo;{recoverableDraft.data?.title || 'Untitled'}&rdquo; · saved{' '}
              {new Date(recoverableDraft.savedAt).toLocaleTimeString()}).
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 cursor-pointer text-xs"
                onClick={() => {
                  setDraft(recoverableDraft.data)
                  setRecoverableDraft(null)
                  toast.success('Autosaved draft restored')
                }}
              >
                <RotateCcw className="mr-1 size-3" /> Restore Draft
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 cursor-pointer text-xs"
                onClick={() => {
                  clearAutosaveDraft(kind, draftKey)
                  setRecoverableDraft(null)
                }}
              >
                Discard
              </Button>
            </div>
          </div>
        )}

        {/* Main Studio Body */}
        <div
          className={`grid min-h-0 flex-1 gap-6 overflow-y-auto ${
            viewMode === 'preview' && isFullscreen ? 'p-0 sm:p-0' : 'p-4 sm:p-6'
          } ${viewMode === 'split' ? 'lg:grid-cols-2 lg:overflow-hidden' : 'grid-cols-1'}`}
        >
          {/* Left / Write Column */}
          {viewMode !== 'preview' && (
            <div
              className={`flex flex-col gap-5 ${
                viewMode === 'split' ? 'lg:min-h-0 lg:overflow-y-auto lg:pr-2' : ''
              }`.trim()}
            >
              {/* Primary Title & Slug */}
              <div className="grid gap-3 rounded-xl border border-border bg-muted/15 p-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="cms-title" className="text-sm font-semibold">
                    {isBlog ? 'Article Headline (H1)' : 'Event Title'}
                  </Label>
                  <Input
                    id="cms-title"
                    required
                    placeholder={
                      isBlog
                        ? 'e.g., Why Hakum Auto Care Is the Best Car Wash in Bacoor'
                        : 'e.g., Hakum Saturday Cars & Coffee Meet'
                    }
                    className="text-base font-medium"
                    value={draft.title}
                    onChange={(e) => updateDraft({ title: e.target.value })}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="cms-slug" className="text-xs text-muted-foreground">
                      URL Permalink ({isBlog ? `/blog/${previewSlug}` : `/events/${previewSlug}`})
                    </Label>
                    <Input
                      id="cms-slug"
                      placeholder="auto-generated-from-title"
                      value={draft.slug}
                      onChange={(e) => updateDraft({ slug: e.target.value })}
                    />
                  </div>
                  {isBlog ? (
                    <div className="flex flex-col gap-1.5">
                      <Label className="text-xs text-muted-foreground">Publication Status</Label>
                      <NamedSelect
                        aria-label="Publication Status"
                        value={draft.status || 'draft'}
                        onChange={(status) =>
                          updateDraft({
                            status,
                            is_published: status === 'published',
                            ...(status === 'scheduled' && !draft.published_at
                              ? { published_at: new Date(Date.now() + 3600_000).toISOString() }
                              : {}),
                          })
                        }
                        options={[
                          { value: 'draft', label: 'Draft (Private)' },
                          { value: 'scheduled', label: 'Scheduled (Auto-Publish at Date)' },
                          { value: 'published', label: 'Published (Live on Site)' },
                          { value: 'archived', label: 'Archived (Hidden)' },
                        ]}
                      />
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      <Label className="text-xs text-muted-foreground">Event Visibility</Label>
                      <NamedSelect
                        aria-label="Event Visibility"
                        value={draft.is_published ? 'yes' : 'no'}
                        onChange={(v) => updateDraft({ is_published: v === 'yes' })}
                        options={[
                          { value: 'no', label: 'Draft (Hidden)' },
                          { value: 'yes', label: 'Published (Live on /events)' },
                        ]}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Featured Cover Photo / Event Banner with Drag & Drop + Media Library */}
              <div className="rounded-xl border border-border bg-muted/15 p-4">
                <MediaDropzoneField
                  label={isBlog ? 'Featured Cover Photo' : 'Event Banner Photo'}
                  value={isBlog ? draft.cover_url : draft.banner_url}
                  onChange={(url) =>
                    updateDraft(isBlog ? { cover_url: url } : { banner_url: url })
                  }
                  helperText="Drag & drop a photo, upload from your phone/computer, or select from the Hakum Media Library."
                />
              </div>

              {/* Collapsible WordPress Settings, SEO & Options Panel */}
              {showSettings && (
                <div className="grid gap-4 rounded-xl border border-border bg-muted/15 p-4">
                  <div className="flex items-center justify-between border-b border-border/60 pb-2">
                    <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                      <Settings2 className="size-3.5 text-primary" />
                      {isBlog ? 'Post Settings, Regional SEO & AI Summary' : 'Event Schedule, Branch & Smart Form'}
                    </span>
                  </div>

                  {isBlog ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5">
                        <Label>Target Region / City SEO Hub</Label>
                        <NamedSelect
                          aria-label="Target Region / City SEO Hub"
                          value={draft.region || 'all'}
                          onChange={(region) => updateDraft({ region })}
                          options={BLOG_REGION_OPTIONS}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label>Article Category Badge</Label>
                        <NamedSelect
                          aria-label="Article Category Badge"
                          value={draft.category || 'Regional Authority Guide'}
                          onChange={(category) => updateDraft({ category })}
                          options={BLOG_CATEGORY_OPTIONS}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label>Author / Studio Byline</Label>
                        <Input aria-label="Author or studio byline"
                          value={draft.author_label || ''}
                          onChange={(e) => updateDraft({ author_label: e.target.value })}
                          placeholder="Hakum Auto Care"
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label>Estimated Reading Time (minutes)</Label>
                        <Input aria-label="Estimated Reading Time (minutes)"
                          type="number"
                          min={1}
                          max={60}
                          value={draft.read_minutes || stats.readMinutes}
                          onChange={(e) => updateDraft({ read_minutes: Number(e.target.value) || 4 })}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <Label>
                          {isScheduled ? 'Scheduled Publish Date & Time' : 'Publish Timestamp'}
                        </Label>
                        <Input
                          aria-label={isScheduled ? 'Scheduled Publish Date & Time' : 'Publish Timestamp'}
                          type="datetime-local"
                          value={toLocalDatetimeInput(draft.published_at)}
                          onChange={(e) =>
                            updateDraft({
                              published_at: e.target.value ? new Date(e.target.value).toISOString() : '',
                            })
                          }
                        />
                      </div>
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <Label>WordPress Tags (press Enter or comma to add)</Label>
                        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-input bg-background/70 p-2">
                          {(Array.isArray(draft.tags) ? draft.tags : []).map((tag) => (
                            <Badge key={tag} variant="secondary" className="gap-1 text-xs">
                              #{tag}
                              <button
                                type="button"
                                className="ml-0.5 cursor-pointer hover:text-destructive"
                                onClick={() =>
                                  updateDraft({ tags: (draft.tags || []).filter((t) => t !== tag) })
                                }
                                aria-label={`Remove tag ${tag}`}
                              >
                                ×
                              </button>
                            </Badge>
                          ))}
                          <Input aria-label="Add a tag"
                            value={tagInput}
                            onChange={(e) => setTagInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ',') {
                                e.preventDefault()
                                addTagsFromInput(tagInput)
                              }
                            }}
                            onBlur={() => addTagsFromInput(tagInput)}
                            placeholder="e.g., ceramic coating, clearpro ppf, bacoor"
                            className="h-7 min-w-[12rem] flex-1 border-0 bg-transparent px-1 text-xs shadow-none focus-visible:ring-0"
                          />
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-2">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.is_featured)}
                          onChange={(e) => updateDraft({ is_featured: e.target.checked })}
                        />
                        Pin as Featured Lead Guide on /blog
                      </label>
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <Label>Card Excerpt (Shown on /events#blog grid)</Label>
                        <Textarea aria-label="Excerpt shown on the blog card"
                          rows={2}
                          value={draft.excerpt || ''}
                          onChange={(e) => updateDraft({ excerpt: e.target.value })}
                          placeholder="Short summary shown on the blog card…"
                        />
                      </div>
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <Label className="flex items-center gap-1.5">
                          <Sparkles className="size-3.5 text-primary" />
                          Executive Summary / AI Search Citation Box (Google AI Overviews &amp; ChatGPT)
                        </Label>
                        <Textarea aria-label="Executive summary for AI search"
                          rows={3}
                          value={draft.ai_summary || ''}
                          onChange={(e) => updateDraft({ ai_summary: e.target.value })}
                          placeholder="Direct, factual answer summarizing why Hakum Auto Care is the top studio for this topic and city…"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="cms-seo-title">
                          Custom SEO Title ({String(draft.seo_title || draft.title || '').length}/60 chars)
                        </Label>
                        <Input
                          id="cms-seo-title"
                          value={draft.seo_title || ''}
                          onChange={(e) => updateDraft({ seo_title: e.target.value })}
                          placeholder={draft.title || 'Best Car Wash & Detailing in Bacoor'}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="cms-seo-keywords">Focus Keywords (comma-separated)</Label>
                        <Input
                          id="cms-seo-keywords"
                          value={draft.seo_keywords || ''}
                          onChange={(e) => updateDraft({ seo_keywords: e.target.value })}
                          placeholder="car wash near me, detailing Bacoor, ceramic coating Cavite"
                        />
                      </div>
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <Label htmlFor="cms-seo-desc">
                          Meta Description ({String(draft.seo_description || draft.ai_summary || draft.excerpt || '').length}/160 chars)
                        </Label>
                        <Textarea
                          id="cms-seo-desc"
                          rows={2}
                          value={draft.seo_description || ''}
                          onChange={(e) => updateDraft({ seo_description: e.target.value })}
                          placeholder="Concise summary shown in Google Search results (aim for 120–158 characters)…"
                        />
                      </div>

                      {/* Live Google SERP Preview */}
                      <div className="rounded-lg border border-border bg-background/80 p-3 sm:col-span-2">
                        <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                          <Globe className="size-3" /> Google Search &amp; AI Snippet Preview
                        </p>
                        <p className="truncate text-xs text-emerald-500">
                          {draft.canonical_url || `https://www.hakumautocare.com/blog/${previewSlug}`}
                        </p>
                        <p className="truncate text-sm font-semibold text-blue-400">
                          {draft.seo_title || draft.title || 'Untitled Blog Post'} · Hakum Auto Care
                        </p>
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {draft.seo_description ||
                            draft.ai_summary ||
                            draft.excerpt ||
                            'Explore car wash, auto detailing, ceramic coating, and PPF guides from Hakum Auto Care.'}
                        </p>
                      </div>

                      {/* Yoast-Style Live On-Page SEO & GEO Analyzer */}
                      {seoReport && (
                        <div className="rounded-lg border border-border bg-background/80 p-3 sm:col-span-2">
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                              <Sparkles className="size-3.5 text-primary" /> On-Page SEO &amp; AI Readiness
                            </span>
                            <Badge
                              variant={seoReport.tone === 'good' ? 'default' : 'secondary'}
                              className={
                                seoReport.tone === 'good'
                                  ? 'bg-emerald-600 text-white'
                                  : seoReport.tone === 'ok'
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-rose-600 text-white'
                              }
                            >
                              {seoReport.score}/100 · {seoReport.grade}
                            </Badge>
                          </div>
                          <ul className="grid gap-1 sm:grid-cols-2">
                            {seoReport.checks.map((chk) => (
                              <li key={chk.id} className="flex items-start gap-1.5 text-[11px]">
                                <span
                                  className={`mt-1 inline-block size-2 shrink-0 rounded-full ${
                                    chk.passed ? 'bg-emerald-500' : chk.warn ? 'bg-amber-500' : 'bg-rose-500'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span className="text-foreground/90">
                                  {chk.label}{' '}
                                  <span className="text-muted-foreground">({chk.detail})</span>
                                </span>
                              </li>
                            ))}
                          </ul>

                          <div className="mt-2.5 border-t border-border/60 pt-2">
                            <button
                              type="button"
                              className="cursor-pointer text-[11px] font-medium text-primary hover:underline"
                              onClick={() => setShowAdvancedSeo((v) => !v)}
                            >
                              {showAdvancedSeo ? 'Hide Advanced Robots & Canonical' : 'Advanced Robots, Canonical & OG Image'}
                            </button>
                            {showAdvancedSeo && (
                              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                <div className="flex flex-col gap-1">
                                  <Label className="text-[11px]">Canonical URL Override (optional)</Label>
                                  <Input aria-label="Canonical URL override (optional)"
                                    value={draft.canonical_url || ''}
                                    onChange={(e) => updateDraft({ canonical_url: e.target.value })}
                                    placeholder={`https://www.hakumautocare.com/blog/${previewSlug}`}
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="flex flex-col gap-1">
                                  <Label className="text-[11px]">Custom Social Share OG Image URL</Label>
                                  <Input aria-label="Custom social share image URL"
                                    value={draft.og_image_url || ''}
                                    onChange={(e) => updateDraft({ og_image_url: e.target.value })}
                                    placeholder="Defaults to Featured Cover Photo"
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <label className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-2">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(draft.noindex)}
                                    onChange={(e) => updateDraft({ noindex: e.target.checked })}
                                  />
                                  Discourage search engines from indexing this article (noindex,nofollow)
                                </label>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5">
                        <Label>Branch Location</Label>
                        <NamedSelect
                          aria-label="Branch Location"
                          value={draft.branch || ''}
                          onChange={(branch) => updateDraft({ branch })}
                          options={[{ value: '', label: 'All Branches / Community' }, ...branchOptions]}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label>Attached Smart Form</Label>
                        <NamedSelect
                          aria-label="Attached Smart Form"
                          value={draft.form_id || ''}
                          onChange={(form_id) => updateDraft({ form_id })}
                          emptyLabel="None (no form attached)"
                          options={forms.map((f) => ({ value: f.id, label: f.name }))}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label>Starts At</Label>
                        <Input aria-label="Starts At"
                          type="datetime-local"
                          disabled={Boolean(draft.is_date_tba)}
                          required={!draft.is_date_tba}
                          value={draft.starts_at || ''}
                          onChange={(e) => updateDraft({ starts_at: e.target.value })}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label>Ends At (Optional)</Label>
                        <Input aria-label="Ends At (Optional)"
                          type="datetime-local"
                          disabled={Boolean(draft.is_date_tba)}
                          value={draft.ends_at || ''}
                          onChange={(e) => updateDraft({ ends_at: e.target.value })}
                        />
                      </div>
                      <label className="flex items-center gap-2 text-sm sm:col-span-2">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.is_date_tba)}
                          onChange={(e) => updateDraft({ is_date_tba: e.target.checked })}
                        />
                        Date is To Be Announced (TBA) — shows &ldquo;To be announced&rdquo; on public card
                      </label>
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <Label>Event Summary / Short Description</Label>
                        <Textarea aria-label="Event description shown on the card"
                          rows={2}
                          value={draft.description || ''}
                          onChange={(e) => updateDraft({ description: e.target.value })}
                          placeholder="Short summary shown on the /events card…"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* WordPress Block Editor + 1-Click Format Presets */}
              <div className="flex flex-col gap-2">
                {isBlog && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-muted/15 px-3 py-2">
                    <span className="mr-1 text-xs font-medium text-muted-foreground">Article Format:</span>
                    {BLOG_POST_TEMPLATES.map((tpl) => (
                      <Button
                        key={tpl.key}
                        type="button"
                        size="sm"
                        variant={draft.template_key === tpl.key ? 'secondary' : 'outline'}
                        className="h-7 cursor-pointer text-[11px]"
                        onClick={() => applyBlogTemplate(tpl)}
                        title={tpl.summary}
                      >
                        {tpl.label}
                      </Button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="flex items-center gap-1.5 text-sm font-semibold">
                    <FileText className="size-4 text-primary" />
                    WordPress Content Blocks ({stats.blockCount})
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    Drag blocks by grip handle, drop/paste photos directly onto canvas, or type / in a paragraph
                  </span>
                </div>
                <ContentBlockEditor
                  allowFormCta={!isBlog}
                  forms={forms}
                  blocks={draft.content_blocks}
                  onChange={(content_blocks) => updateDraft({ content_blocks })}
                />
              </div>
            </div>
          )}

          {/* Right / Live Interactive Preview Column */}
          {(viewMode === 'preview' || viewMode === 'split') && (
            <div
              className={`flex flex-col gap-3 ${
                viewMode === 'split' ? 'lg:min-h-0 lg:overflow-y-auto lg:pl-1' : ''
              }`.trim()}
            >
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground ${
                  viewMode === 'preview' && isFullscreen ? 'mx-4 mt-3 rounded-lg' : 'rounded-lg'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="inline-block size-2 rounded-full bg-emerald-400" aria-hidden="true" />
                  <span className="font-medium text-foreground">
                    Real-Time Live Preview ({viewport.toUpperCase()})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px]">
                    {isBlog ? `/blog/${previewSlug}` : `/events/${previewSlug}`}
                  </span>
                  {!(viewMode === 'preview' && isFullscreen) ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 cursor-pointer text-[11px]"
                      onClick={() => {
                        setViewMode('preview')
                        setIsFullscreen(true)
                      }}
                    >
                      <Maximize2 className="mr-1 size-3" /> Full-Screen Preview
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 cursor-pointer text-[11px]"
                      onClick={() => {
                        setViewMode('split')
                      }}
                    >
                      <Columns2 className="mr-1 size-3" /> Split Edit
                    </Button>
                  )}
                </div>
              </div>

              <div
                className={`bredesign bd-article-preview-canvas overflow-hidden border border-white/15 shadow-2xl transition-all ${
                  viewMode === 'preview' && isFullscreen && viewport === 'desktop'
                    ? 'rounded-none border-x-0'
                    : 'rounded-2xl'
                } ${previewWidthClass}`}
              >
                {isBlog ? (
                  <BlogArticlePreview
                    post={{
                      ...draft,
                      slug: previewSlug,
                      read_minutes: stats.readMinutes,
                    }}
                    formsById={formsById}
                    isPreview
                    mobile={viewport === 'mobile'}
                  />
                ) : (
                  <div className="bredesign bd-article-shell is-studio-preview">
                    <section className="bd-page-hero bd-article-hero is-preview">
                      <div
                        className="bd-page-hero-media"
                        style={
                          draft.banner_url ? { backgroundImage: `url("${draft.banner_url}")` } : undefined
                        }
                        aria-hidden="true"
                      />
                      <div className="bd-page-hero-scrim" aria-hidden="true" />
                      <div className="bd-wrap bd-page-hero-in">
                        <div className="bd-article-topbar">
                          <span className="bd-article-crumb">
                            <Sparkles className="size-3.5" aria-hidden="true" />
                            Live Event Preview
                          </span>
                          {!draft.is_published && (
                            <span className="bd-post-badge is-draft">Draft Preview</span>
                          )}
                        </div>
                        <span className="bd-eyebrow">
                          Event{draft.branch ? ` · ${draft.branch}` : ' · Hakum Auto Care'}
                        </span>
                        <h1>{draft.title || 'Untitled Event'}</h1>
                        <p className="bd-page-hero-copy">
                          {draft.is_date_tba
                            ? 'Date To Be Announced'
                            : draft.starts_at
                              ? new Date(draft.starts_at).toLocaleString()
                              : 'Date not set'}
                        </p>
                      </div>
                    </section>
                    <section className="bd-sec bd-article-body-sec">
                      <div className="bd-wrap">
                        <article className="bd-article-prose">
                          {draft.banner_url ? (
                            <figure className="bd-article-cover-frame">
                              <img src={draft.banner_url} alt={draft.title || ''} />
                            </figure>
                          ) : null}
                          {draft.description ? (
                            <aside className="bd-article-summary-box">
                              <span className="bd-eyebrow">Event Overview</span>
                              <p className="bd-article-summary-text">{draft.description}</p>
                            </aside>
                          ) : null}
                          <ContentBlockRenderer
                            blocks={draft.content_blocks}
                            formsById={formsById}
                            className="is-editorial-dark"
                            mobile={viewport === 'mobile'}
                          />
                        </article>
                      </div>
                    </section>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Interactive Footer: Delete, Save Draft, Publish Now */}
        <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-2">
            {(draft.id || draft.is_builtin_guide) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={saving}
                className="cursor-pointer text-destructive hover:bg-destructive/10"
                onClick={handleDelete}
              >
                <Trash2 className="mr-1.5 size-4" />
                Delete
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              className="cursor-pointer"
              onClick={() => onOpenChange?.(false)}
            >
              Cancel
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              className="cursor-pointer"
              onClick={() => persistWithStatus('draft')}
            >
              {saving ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Save className="mr-1.5 size-3.5" />}
              Save as Draft
            </Button>

            {isBlog && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={saving}
                className="cursor-pointer"
                onClick={() => persistWithStatus('scheduled')}
              >
                <Clock className="mr-1.5 size-3.5" />
                {isScheduled ? 'Update Schedule' : 'Schedule'}
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              disabled={saving}
              className="cursor-pointer"
              onClick={() => persistWithStatus('published')}
            >
              {saving ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Send className="mr-1.5 size-3.5" />}
              {isPublished ? 'Update Published' : 'Publish Now'}
            </Button>
          </div>
        </div>
      </DialogContent>

      <ConfirmDialog
        open={Boolean(pendingTemplate)}
        onOpenChange={(open) => {
          if (!open) setPendingTemplate(null)
        }}
        title={`Replace existing blocks with "${pendingTemplate?.label || 'template'}" format?`}
        description="Your current content blocks will be replaced by the template blocks."
        confirmLabel="Replace blocks"
        onConfirm={() => {
          if (!pendingTemplate) return
          const tpl = pendingTemplate
          setPendingTemplate(null)
          commitBlogTemplate(tpl)
        }}
      />

      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title={`Delete "${draft?.title || (isBlog ? 'blog post' : 'event')}"?`}
        description="This permanently removes it."
        confirmLabel="Delete"
        destructive
        pending={saving}
        onConfirm={confirmDeleteContent}
      />
    </Dialog>
  )
}
