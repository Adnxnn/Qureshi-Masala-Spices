import 'server-only'

import { unstable_cache } from 'next/cache'
import { CATALOG_TAG, createPublicClient } from './public-data'
import type { Category } from '@/types'

const readCategories = unstable_cache(
  async (): Promise<Category[]> => {
    const { data, error } = await (createPublicClient() as any)
      .from('categories')
      .select('*')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []) as Category[]
  },
  ['active-categories'],
  { tags: [CATALOG_TAG], revalidate: 300 },
)

export async function getActiveCategories(): Promise<Category[]> {
  try {
    return await readCategories()
  } catch (error) {
    console.error('[categories] unexpected failure:', error)
    return []
  }
}
