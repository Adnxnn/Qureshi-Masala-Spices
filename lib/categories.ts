import 'server-only'

import { createServerSupabaseClient } from './supabaseServer'
import type { Category } from '@/types'

export async function getActiveCategories(): Promise<Category[]> {
  try {
    const { data, error } = await (createServerSupabaseClient() as any)
      .from('categories')
      .select('*')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true })
    if (error) {
      console.error('[categories] read failed:', error.message)
      return []
    }
    return (data ?? []) as Category[]
  } catch (error) {
    console.error('[categories] unexpected failure:', error)
    return []
  }
}
