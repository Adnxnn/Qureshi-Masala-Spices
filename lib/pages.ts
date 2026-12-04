import 'server-only'

import { cache } from 'react'
import { isPreviewing } from './site-config-server'
import { createAdminSupabaseClient } from './supabaseAdmin'
import type { PageBlock } from './page-blocks'

export type PublicPage = { slug: string; title: string; description: string; blocks: PageBlock[]; isDraft: boolean }

// A published page, or the draft for an admin in preview mode.
export const getPageBySlug = cache(async (slug: string): Promise<PublicPage | null> => {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null
  const preview = await isPreviewing()
  const { data } = await (createAdminSupabaseClient() as any)
    .from('pages')
    .select('slug, title, description, blocks, is_published, draft_title, draft_description, draft_blocks')
    .eq('slug', slug)
    .maybeSingle()
  if (!data) return null

  if (preview && data.draft_blocks !== null) {
    return { slug: data.slug, title: data.draft_title ?? data.title, description: data.draft_description ?? '', blocks: data.draft_blocks ?? [], isDraft: true }
  }
  if (!data.is_published && !preview) return null
  return { slug: data.slug, title: data.title, description: data.description ?? '', blocks: data.blocks ?? [], isDraft: !data.is_published }
})
