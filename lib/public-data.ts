import 'server-only'
import { createClient } from '@supabase/supabase-js'

// Public shop data (products, settings, categories, reviews) is the same for every
// visitor, so it is read with a plain anonymous client (no cookies) and cached for a
// short time. Any admin change or new order refreshes it at once (see lib/revalidate.ts).
export const CATALOG_TAG = 'catalog'

export function createPublicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) throw new Error('Supabase is not configured')
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
}
