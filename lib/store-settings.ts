import 'server-only'

import { createServerSupabaseClient } from '@/lib/supabaseServer'
import { PACK_WEIGHTS, type Product, type StoreSettings } from '@/types'

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  accepting_orders: true,
  closed_message: null,
  enabled_weights: [...PACK_WEIGHTS],
  online_payments_enabled: false,
}

// If the settings row can't be read, fall back to "open, all sizes" so a
// database hiccup never takes the shop offline.
export async function getStoreSettings(): Promise<StoreSettings> {
  try {
    const supabase = createServerSupabaseClient()
    const { data, error } = await (supabase as any)
      .from('store_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle()

    if (error || !data) {
      if (error) console.error('[store-settings] read failed:', error.message)
      return DEFAULT_STORE_SETTINGS
    }

    return {
      accepting_orders: data.accepting_orders !== false,
      closed_message: data.closed_message ?? null,
      enabled_weights: Array.isArray(data.enabled_weights)
        ? data.enabled_weights.map(Number)
        : [...PACK_WEIGHTS],
      online_payments_enabled: data.online_payments_enabled === true,
    }
  } catch (error) {
    console.error('[store-settings] unexpected failure:', error)
    return DEFAULT_STORE_SETTINGS
  }
}

// Hide pack sizes the admin has switched off. Products left with no
// available size are dropped from the storefront.
export function applyEnabledWeights<T extends Pick<Product, 'variants'>>(
  products: T[],
  enabledWeights: number[],
): T[] {
  return products
    .map((product) => ({
      ...product,
      variants: (product.variants ?? []).filter((variant) =>
        enabledWeights.includes(variant.weight_grams),
      ),
    }))
    .filter((product) => product.variants.length > 0)
}
