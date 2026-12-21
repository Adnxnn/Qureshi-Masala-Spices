'use server'

import { revalidatePath } from './revalidate'
import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { can } from './permissions'
import { slugify, validateBlocks, type PageBlock } from './page-blocks'
import { createAdminSupabaseClient } from './supabaseAdmin'

export type PageSummary = { id: string; slug: string; title: string; is_published: boolean; has_draft: boolean; draft_status: 'draft' | 'review' | null; updated_at: string }

export type PageDetail = {
  id: string
  slug: string
  title: string
  description: string
  blocks: PageBlock[]
  is_published: boolean
  published_at: string | null
  draft_status: 'draft' | 'review' | null
  updated_by_email: string | null
  updated_at: string
  versions: Array<{ id: number; created_at: string; created_by_email: string | null; note: string | null }>
  canPublish: boolean
}

type SaveResult = { ok: true } | { ok: false; errors: Record<string, string>; message: string }

const RESERVED = new Set(['admin', 'api', 'shop', 'order', 'account', 'login'])

const db = () => createAdminSupabaseClient() as any
const versionKey = (id: string) => `page:${id}`

export async function adminListPages(): Promise<PageSummary[]> {
  await requireAdminContext('homepage')
  const { data, error } = await db().from('pages').select('id, slug, title, is_published, draft_blocks, draft_status, updated_at').order('updated_at', { ascending: false })
  if (error) throw new Error(`Could not load pages: ${error.message}`)
  return (data ?? []).map((row: any) => ({ id: row.id, slug: row.slug, title: row.title, is_published: row.is_published, has_draft: row.draft_blocks !== null, draft_status: row.draft_status, updated_at: row.updated_at }))
}

export async function adminCreatePage(title: string, slugInput?: string): Promise<{ id: string }> {
  const { actor } = await requireAdminContext('homepage')
  const cleanTitle = title.trim().slice(0, 120)
  const slug = slugify(slugInput?.trim() || cleanTitle)
  if (!cleanTitle) throw new Error('Give the page a title.')
  if (!slug || RESERVED.has(slug)) throw new Error('Choose a different page address.')

  const { data, error } = await db()
    .from('pages')
    .insert({ slug, title: cleanTitle, blocks: [], draft_title: cleanTitle, draft_blocks: [], draft_status: 'draft', updated_by_email: actor.email })
    .select('id')
    .single()
  if (error) throw new Error(error.code === '23505' ? 'A page with this address already exists.' : `Could not create the page: ${error.message}`)

  await logActivity(actor, { action: 'create', entityType: 'page', entityId: data.id, summary: `Created page "${cleanTitle}" (/p/${slug})` })
  return { id: data.id }
}

export async function adminGetPage(id: string): Promise<PageDetail> {
  const { actor } = await requireAdminContext('homepage')
  const [{ data: page, error }, { data: versions }] = await Promise.all([
    db().from('pages').select('*').eq('id', id).maybeSingle(),
    db().from('site_config_versions').select('id, created_at, created_by_email, note').eq('key', versionKey(id)).order('created_at', { ascending: false }).limit(20),
  ])
  if (error || !page) throw new Error('Page not found.')
  const hasDraft = page.draft_blocks !== null
  return {
    id: page.id,
    slug: page.slug,
    title: hasDraft ? page.draft_title ?? page.title : page.title,
    description: (hasDraft ? page.draft_description : page.description) ?? '',
    blocks: (hasDraft ? page.draft_blocks : page.blocks) ?? [],
    is_published: page.is_published,
    published_at: page.published_at,
    draft_status: hasDraft ? page.draft_status : null,
    updated_by_email: page.updated_by_email,
    updated_at: page.updated_at,
    versions: versions ?? [],
    canPublish: can(actor.role, 'publish'),
  }
}

function cleanPage(input: { title: string; description: string; blocks: unknown }) {
  const { blocks, errors } = validateBlocks(input.blocks)
  const title = String(input.title ?? '').trim().slice(0, 120)
  if (!title) errors.title = 'Give the page a title.'
  return { title, description: String(input.description ?? '').trim().slice(0, 300), blocks, errors }
}

export async function adminSavePageDraft(id: string, input: { title: string; description: string; blocks: unknown }, submitForReview = false): Promise<SaveResult> {
  const { actor } = await requireAdminContext('homepage')
  const page = cleanPage(input)
  if (Object.keys(page.errors).length) return { ok: false, errors: page.errors, message: 'Please fix the highlighted fields.' }

  const { error } = await db()
    .from('pages')
    .update({ draft_title: page.title, draft_description: page.description || null, draft_blocks: page.blocks, draft_status: submitForReview ? 'review' : 'draft', updated_at: new Date().toISOString(), updated_by_email: actor.email })
    .eq('id', id)
  if (error) throw new Error(`Could not save: ${error.message}`)

  await logActivity(actor, { action: submitForReview ? 'submit_for_review' : 'save_draft', entityType: 'page', entityId: id, summary: submitForReview ? `Sent page "${page.title}" for approval` : `Saved a draft of page "${page.title}"` })
  return { ok: true }
}

// Publish the submitted content (or the saved draft). Owners and managers only.
export async function adminPublishPage(id: string, input?: { title: string; description: string; blocks: unknown }): Promise<SaveResult> {
  const { actor } = await requireAdminContext('publish')
  const { data: row } = await db().from('pages').select('*').eq('id', id).maybeSingle()
  if (!row) return { ok: false, errors: {}, message: 'Page not found.' }

  const source = input ?? { title: row.draft_title ?? row.title, description: row.draft_description ?? row.description ?? '', blocks: row.draft_blocks ?? row.blocks }
  const page = cleanPage(source)
  if (Object.keys(page.errors).length) return { ok: false, errors: page.errors, message: 'Please fix the highlighted fields.' }

  const now = new Date().toISOString()
  const { error } = await db()
    .from('pages')
    .update({ title: page.title, description: page.description || null, blocks: page.blocks, is_published: true, published_at: now, draft_title: null, draft_description: null, draft_blocks: null, draft_status: null, updated_at: now, updated_by_email: actor.email })
    .eq('id', id)
  if (error) throw new Error(`Could not publish: ${error.message}`)

  const approvedFrom = row.draft_status === 'review' && row.updated_by_email !== actor.email ? row.updated_by_email : null
  await db().from('site_config_versions').insert({ key: versionKey(id), value: { title: page.title, description: page.description, blocks: page.blocks }, created_by: actor.id, created_by_email: actor.email, note: approvedFrom ? `Approved draft by ${approvedFrom}` : 'Published' })
  await logActivity(actor, { action: 'publish', entityType: 'page', entityId: id, summary: approvedFrom ? `Approved and published page "${page.title}" (draft by ${approvedFrom})` : `Published page "${page.title}" (/p/${row.slug})` })
  revalidatePath(`/p/${row.slug}`)
  return { ok: true }
}

export async function adminUnpublishPage(id: string) {
  const { actor } = await requireAdminContext('publish')
  const { data: row } = await db().from('pages').update({ is_published: false, updated_at: new Date().toISOString() }).eq('id', id).select('slug, title').single()
  await logActivity(actor, { action: 'unpublish', entityType: 'page', entityId: id, summary: `Took page "${row?.title}" offline` })
  if (row) revalidatePath(`/p/${row.slug}`)
}

export async function adminDiscardPageDraft(id: string) {
  const { actor } = await requireAdminContext('homepage')
  await db().from('pages').update({ draft_title: null, draft_description: null, draft_blocks: null, draft_status: null }).eq('id', id)
  await logActivity(actor, { action: 'discard_draft', entityType: 'page', entityId: id, summary: 'Discarded a page draft' })
}

export async function adminDeletePage(id: string) {
  const { actor } = await requireAdminContext('publish')
  const { data: row } = await db().from('pages').delete().eq('id', id).select('slug, title').single()
  await logActivity(actor, { action: 'delete', entityType: 'page', entityId: id, summary: `Deleted page "${row?.title}"`, before: row })
  if (row) revalidatePath(`/p/${row.slug}`)
}

// Restore an earlier published version as the live page.
export async function adminRestorePageVersion(pageId: string, versionId: number): Promise<SaveResult> {
  await requireAdminContext('publish')
  const { data: version } = await db().from('site_config_versions').select('value, created_at').eq('id', versionId).eq('key', versionKey(pageId)).maybeSingle()
  if (!version) return { ok: false, errors: {}, message: 'That version no longer exists.' }
  return adminPublishPage(pageId, { title: version.value.title, description: version.value.description ?? '', blocks: version.value.blocks })
}

export async function adminGetPendingPageApprovals() {
  const { actor } = await requireAdminContext('dashboard')
  if (!can(actor.role, 'publish')) return []
  const { data } = await db().from('pages').select('id, title, updated_by_email').eq('draft_status', 'review')
  return (data ?? []) as Array<{ id: string; title: string; updated_by_email: string | null }>
}
