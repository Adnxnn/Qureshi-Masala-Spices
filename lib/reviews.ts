import 'server-only'

import { createServerSupabaseClient } from '@/lib/supabaseServer'
import type { Review } from '@/types'

export async function getPublishedReviews(limit = 20): Promise<Review[]> {
  try {
    const { data, error } = await (createServerSupabaseClient() as any)
      .from('reviews')
      .select('*')
      .eq('is_published', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) {
      console.error('[reviews] read failed:', error.message)
      return []
    }
    return (data ?? []) as Review[]
  } catch (error) {
    console.error('[reviews] unexpected failure:', error)
    return []
  }
}
