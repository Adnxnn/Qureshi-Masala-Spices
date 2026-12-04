'use server'

import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { createAdminSupabaseClient } from './supabaseAdmin'

const BUCKET = 'product-images'
const FOLDERS = ['media', 'banners', 'products', 'recipes'] as const
export type MediaFolder = (typeof FOLDERS)[number]

export type MediaFile = { path: string; url: string; name: string; size: number; created_at: string; folder: MediaFolder }

// Lists images in the storage bucket. Uploads are stored as
// folder/YYYY-MM-DD/uuid.ext, so walk two levels.
export async function adminListMedia(folder: MediaFolder = 'media'): Promise<MediaFile[]> {
  await requireAdminContext('homepage')
  if (!FOLDERS.includes(folder)) throw new Error('Unknown folder.')
  const storage = createAdminSupabaseClient().storage.from(BUCKET)

  const { data: days, error } = await storage.list(folder, { limit: 100, sortBy: { column: 'name', order: 'desc' } })
  if (error) throw new Error(`Could not list images: ${error.message}`)

  const files: MediaFile[] = []
  for (const day of (days ?? []).filter((entry) => !entry.id).slice(0, 60)) {
    const { data: entries } = await storage.list(`${folder}/${day.name}`, { limit: 200, sortBy: { column: 'created_at', order: 'desc' } })
    for (const entry of entries ?? []) {
      if (!entry.id) continue
      const path = `${folder}/${day.name}/${entry.name}`
      files.push({
        path,
        name: entry.name,
        url: storage.getPublicUrl(path).data.publicUrl,
        size: Number((entry.metadata as any)?.size ?? 0),
        created_at: entry.created_at ?? '',
        folder,
      })
    }
    if (files.length >= 300) break
  }
  return files
}

export async function adminDeleteMedia(path: string) {
  const { actor } = await requireAdminContext('homepage')
  if (!/^(media|banners)\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]+\.(jpg|png|webp|gif)$/i.test(path)) {
    throw new Error('Only media-library and banner images can be deleted here.')
  }
  const { error } = await createAdminSupabaseClient().storage.from(BUCKET).remove([path])
  if (error) throw new Error(`Could not delete the image: ${error.message}`)
  await logActivity(actor, { action: 'delete', entityType: 'media', entityId: path, summary: 'Deleted an image from the media library' })
}
