'use server'

import { cookies } from 'next/headers'
import { revalidateTag } from 'next/cache'
import { revalidatePath } from './revalidate'
import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { getConfigGroup, validateConfig, withDefaults } from './config-registry'
import { can } from './permissions'
import { PREVIEW_COOKIE, SITE_CONFIG_TAG } from './site-config-server'
import { createAdminSupabaseClient } from './supabaseAdmin'

export type ConfigVersion = { id: number; created_at: string; created_by_email: string | null; note: string | null; value: Record<string, unknown> }

export type ConfigState = {
  published: Record<string, unknown>
  publishedAt: string | null
  draft: Record<string, unknown> | null
  draftStatus: 'draft' | 'review' | null
  draftUpdatedBy: string | null
  draftUpdatedAt: string | null
  versions: ConfigVersion[]
  canPublish: boolean
  previewing: boolean
}

type SaveResult = { ok: true } | { ok: false; errors: Record<string, string>; message: string }

function groupOrThrow(key: string) {
  const group = getConfigGroup(key)
  if (!group) throw new Error('Unknown settings group.')
  return group
}

function afterPublish() {
  revalidateTag(SITE_CONFIG_TAG)
  revalidatePath('/', 'layout')
}

export async function adminGetConfigState(key: string): Promise<ConfigState> {
  const group = groupOrThrow(key)
  const { actor } = await requireAdminContext('site_config')
  const db = createAdminSupabaseClient() as any
  const [published, draft, versions] = await Promise.all([
    db.from('site_config').select('value, published_at').eq('key', key).maybeSingle(),
    db.from('site_config_drafts').select('*').eq('key', key).maybeSingle(),
    db.from('site_config_versions').select('id, created_at, created_by_email, note, value').eq('key', key).order('created_at', { ascending: false }).limit(20),
  ])

  return {
    published: withDefaults(group, published.data?.value),
    publishedAt: published.data?.published_at ?? null,
    draft: draft.data ? withDefaults(group, draft.data.value) : null,
    draftStatus: draft.data?.status ?? null,
    draftUpdatedBy: draft.data?.updated_by_email ?? null,
    draftUpdatedAt: draft.data?.updated_at ?? null,
    versions: (versions.data ?? []) as ConfigVersion[],
    canPublish: can(actor.role, 'publish'),
    previewing: cookies().get(PREVIEW_COOKIE)?.value === '1',
  }
}

// Save a draft. submitForReview marks it as waiting for approval.
export async function adminSaveConfigDraft(key: string, value: unknown, submitForReview = false): Promise<SaveResult> {
  const group = groupOrThrow(key)
  const { actor } = await requireAdminContext('site_config')
  const { value: cleaned, errors } = validateConfig(group, value)
  if (Object.keys(errors).length) return { ok: false, errors, message: 'Please fix the highlighted fields.' }

  const { error } = await (createAdminSupabaseClient() as any).from('site_config_drafts').upsert({
    key,
    value: cleaned,
    status: submitForReview ? 'review' : 'draft',
    updated_at: new Date().toISOString(),
    updated_by: actor.id,
    updated_by_email: actor.email,
  })
  if (error) throw new Error(`Could not save the draft: ${error.message}`)

  await logActivity(actor, {
    action: submitForReview ? 'submit_for_review' : 'save_draft',
    entityType: 'site_config',
    entityId: key,
    summary: submitForReview ? `Sent "${group.label}" for approval` : `Saved a draft of "${group.label}"`,
    after: cleaned,
  })
  revalidatePath('/admin', 'layout')
  return { ok: true }
}

async function publishValue(key: string, value: Record<string, unknown>, note: string, actor: { id: string; email: string | null }) {
  const db = createAdminSupabaseClient() as any
  const now = new Date().toISOString()
  const { error } = await db.from('site_config').upsert({ key, value, published_at: now, published_by: actor.id })
  if (error) throw new Error(`Could not publish: ${error.message}`)
  await db.from('site_config_versions').insert({ key, value, created_by: actor.id, created_by_email: actor.email, note })
  await db.from('site_config_drafts').delete().eq('key', key)
}

// Publish the given value (or the saved draft). Owners and managers only.
export async function adminPublishConfig(key: string, value?: unknown): Promise<SaveResult> {
  const group = groupOrThrow(key)
  const { actor } = await requireAdminContext('publish')
  const db = createAdminSupabaseClient() as any

  let source = value
  let draftAuthor: string | null = null
  if (source === undefined) {
    const { data: draft } = await db.from('site_config_drafts').select('value, updated_by_email').eq('key', key).maybeSingle()
    if (!draft) return { ok: false, errors: {}, message: 'There is no draft to publish.' }
    source = draft.value
    draftAuthor = draft.updated_by_email
  }

  const { value: cleaned, errors } = validateConfig(group, source)
  if (Object.keys(errors).length) return { ok: false, errors, message: 'Please fix the highlighted fields.' }

  const { data: before } = await db.from('site_config').select('value').eq('key', key).maybeSingle()
  await publishValue(key, cleaned, draftAuthor && draftAuthor !== actor.email ? `Approved draft by ${draftAuthor}` : 'Published', actor)

  await logActivity(actor, {
    action: 'publish',
    entityType: 'site_config',
    entityId: key,
    summary: draftAuthor && draftAuthor !== actor.email ? `Approved and published "${group.label}" (draft by ${draftAuthor})` : `Published "${group.label}"`,
    before: before?.value ?? null,
    after: cleaned,
  })
  afterPublish()
  return { ok: true }
}

export async function adminDiscardConfigDraft(key: string) {
  const group = groupOrThrow(key)
  const { actor } = await requireAdminContext('site_config')
  await (createAdminSupabaseClient() as any).from('site_config_drafts').delete().eq('key', key)
  await logActivity(actor, { action: 'discard_draft', entityType: 'site_config', entityId: key, summary: `Discarded the draft of "${group.label}"` })
  revalidatePath('/admin', 'layout')
}

// Restore an earlier version. This publishes it as a new version, so the
// rollback itself can be undone.
export async function adminRollbackConfig(versionId: number): Promise<SaveResult> {
  const { actor } = await requireAdminContext('publish')
  const db = createAdminSupabaseClient() as any
  const { data: version } = await db.from('site_config_versions').select('*').eq('id', versionId).maybeSingle()
  if (!version) return { ok: false, errors: {}, message: 'That version no longer exists.' }
  const group = groupOrThrow(version.key)

  const { value: cleaned } = validateConfig(group, version.value)
  const { data: before } = await db.from('site_config').select('value').eq('key', version.key).maybeSingle()
  const restoredFrom = new Date(version.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
  await publishValue(version.key, cleaned, `Restored version from ${restoredFrom}`, actor)

  await logActivity(actor, {
    action: 'rollback',
    entityType: 'site_config',
    entityId: version.key,
    summary: `Rolled back "${group.label}" to the version from ${restoredFrom}`,
    before: before?.value ?? null,
    after: cleaned,
  })
  afterPublish()
  return { ok: true }
}

// Preview mode: the signed-in admin sees drafts on the live website.
export async function adminSetPreview(on: boolean) {
  await requireAdminContext('site_config')
  if (on) {
    cookies().set(PREVIEW_COOKIE, '1', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 4 })
  } else {
    cookies().delete(PREVIEW_COOKIE)
  }
  revalidatePath('/', 'layout')
}

// Drafts sent for approval, for the dashboard.
export async function adminGetPendingApprovals() {
  const { actor } = await requireAdminContext('dashboard')
  if (!can(actor.role, 'publish')) return []
  const { data } = await (createAdminSupabaseClient() as any)
    .from('site_config_drafts')
    .select('key, updated_by_email, updated_at')
    .eq('status', 'review')
  return ((data ?? []) as Array<{ key: string; updated_by_email: string | null; updated_at: string }>).map((row) => ({
    ...row,
    label: getConfigGroup(row.key)?.label ?? row.key,
  }))
}
