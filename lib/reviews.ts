import 'server-only'

import { unstable_cache } from 'next/cache'
import { CATALOG_TAG, createPublicClient } from '@/lib/public-data'
import type { Review } from '@/types'

const readReviews = (limit: number) => unstable_cache(
  async (): Promise<Review[]> => {
    const { data, error } = await (createPublicClient() as any)
      .from('reviews')
      .select('*')
      .eq('is_published', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) throw new Error(error.message)
    return (data ?? []) as Review[]
  },
  ['published-reviews', String(limit)],
  { tags: [CATALOG_TAG], revalidate: 300 },
)()

export async function getPublishedReviews(limit = 20): Promise<Review[]> {
  try {
    return await readReviews(limit)
  } catch (error) {
    console.error('[reviews] unexpected failure:', error)
    return []
  }
}
