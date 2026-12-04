import 'server-only'

import { cache } from 'react'
import { cookies } from 'next/headers'
import { unstable_cache } from 'next/cache'
import { createClient } from '@supabase/supabase-js'
import { getAdminContext } from './admin-auth'
import { CONFIG_GROUPS, defaultConfigValues, withDefaults, type ConfigGroup, type ConfigValues } from './config-registry'
import { createAdminSupabaseClient } from './supabaseAdmin'

export const SITE_CONFIG_TAG = 'site-config'
export const PREVIEW_COOKIE = 'qms_preview'

// Published values, cached for all visitors. Publishing calls
// revalidateTag(SITE_CONFIG_TAG) so changes show at once.
const readPublished = unstable_cache(
  async (): Promise<Record<string, unknown>> => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !anonKey) return {}
    const supabase = createClient(url, anonKey, { auth: { persistSession: false } })
    const { data, error } = await supabase.from('site_config').select('key, value')
    if (error) {
      console.error('[site-config] read failed:', error.message)
      return {}
    }
    return Object.fromEntries((data ?? []).map((row: any) => [row.key, row.value]))
  },
  ['site-config-published'],
  { tags: [SITE_CONFIG_TAG], revalidate: 300 },
)

async function readDrafts(): Promise<Record<string, unknown>> {
  const { data } = await (createAdminSupabaseClient() as any).from('site_config_drafts').select('key, value')
  return Object.fromEntries((data ?? []).map((row: any) => [row.key, row.value]))
}

// True when a signed-in admin has switched on preview mode.
export async function isPreviewing(): Promise<boolean> {
  if (cookies().get(PREVIEW_COOKIE)?.value !== '1') return false
  return Boolean(await getAdminContext())
}

// All setting groups, with defaults filled in. In preview mode, an
// admin sees drafts in place of published values.
export const getSiteConfigs = cache(async (): Promise<ConfigValues & { preview: boolean }> => {
  const preview = await isPreviewing()
  const [published, drafts] = await Promise.all([readPublished().catch(() => ({})), preview ? readDrafts() : Promise.resolve({})])
  const values = defaultConfigValues() as unknown as Record<string, unknown>

  for (const group of CONFIG_GROUPS as readonly ConfigGroup[]) {
    const source = (drafts as Record<string, unknown>)[group.key] ?? (published as Record<string, unknown>)[group.key]
    values[group.key] = withDefaults(group, source)
  }

  return { ...(values as unknown as ConfigValues), preview }
})

export async function getSiteConfig<K extends keyof ConfigValues>(key: K): Promise<ConfigValues[K]> {
  return (await getSiteConfigs())[key]
}
