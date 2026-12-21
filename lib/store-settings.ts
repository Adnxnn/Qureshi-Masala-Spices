import 'server-only'
import { isCombo } from './combos'

import { unstable_cache } from 'next/cache'
import { CATALOG_TAG, createPublicClient } from '@/lib/public-data'
import { PACK_WEIGHTS, type ActiveDeal, type ProcessStep, type Product, type StoreSettings } from '@/types'

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  accepting_orders: true,
  closed_message: null,
  enabled_weights: [...PACK_WEIGHTS],
  online_payments_enabled: false,
  deal_product_id: null,
  deal_discount_percent: null,
  deal_ends_at: null,
  deal_title: null,
  process_steps: [],
}

function parseSteps(value: unknown): ProcessStep[] {
  if (!Array.isArray(value)) return []
  return value
    .map((step: any) => ({ title: String(step?.title ?? '').trim(), text: String(step?.text ?? '').trim() }))
    .filter((step) => step.title)
}

// Shared by every visitor: cached for a minute, refreshed when an admin saves.
const readSettingsRow = unstable_cache(
  async (): Promise<any> => {
    const { data, error } = await (createPublicClient() as any).from('store_settings').select('*').eq('id', 1).maybeSingle()
    if (error) throw new Error(error.message)
    return data ?? null
  },
  ['store-settings-row'],
  { tags: [CATALOG_TAG], revalidate: 60 },
)

// If the settings row can't be read, fall back to "open, all sizes" so a
// database hiccup never takes the shop offline.
export async function getStoreSettings(): Promise<StoreSettings> {
  try {
    const data = await readSettingsRow()
    if (!data) return DEFAULT_STORE_SETTINGS
    return {
      accepting_orders: data.accepting_orders !== false,
      closed_message: data.closed_message ?? null,
      enabled_weights: Array.isArray(data.enabled_weights)
        ? data.enabled_weights.map(Number)
        : [...PACK_WEIGHTS],
      online_payments_enabled: data.online_payments_enabled === true,
      deal_product_id: data.deal_product_id ?? null,
      deal_discount_percent: data.deal_discount_percent ?? null,
      deal_ends_at: data.deal_ends_at ?? null,
      deal_title: data.deal_title ?? null,
      process_steps: parseSteps(data.process_steps),
    }
  } catch (error) {
    console.error('[store-settings] unexpected failure:', error)
    return DEFAULT_STORE_SETTINGS
  }
}

export function getActiveDeal(settings: StoreSettings, now = Date.now()): ActiveDeal | null {
  const percent = Number(settings.deal_discount_percent)
  if (!settings.deal_product_id || !settings.deal_ends_at || !(percent >= 1 && percent <= 90)) return null
  if (new Date(settings.deal_ends_at).getTime() <= now) return null
  return {
    productId: settings.deal_product_id,
    discountPercent: percent,
    endsAt: settings.deal_ends_at,
    title: settings.deal_title,
  }
}

export function dealPrice(price: number, discountPercent: number) {
  return Math.max(1, Math.round(price * (1 - discountPercent / 100)))
}

// Discount the deal product's packs. The pre-deal price becomes the
// "was" price. Used for the storefront AND for checkout totals.
export function applyDeal<T extends Pick<Product, 'id' | 'variants'>>(products: T[], deal: ActiveDeal | null): T[] {
  if (!deal) return products
  return products.map((product) =>
    product.id !== deal.productId
      ? product
      : {
          ...product,
          variants: (product.variants ?? []).map((variant) => ({
            ...variant,
            price: dealPrice(variant.price, deal.discountPercent),
            original_price: Math.max(Number(variant.original_price) || 0, variant.price),
          })),
        },
  )
}

// Hide pack sizes the admin has switched off, then apply the deal of the
// day. Products left with no available size are dropped.
export function applyStorefrontRules<T extends Pick<Product, 'id' | 'variants'>>(
  products: T[],
  settings: StoreSettings,
): T[] {
  return applyDeal(applyEnabledWeights(products, settings.enabled_weights), getActiveDeal(settings))
}

export function applyEnabledWeights<T extends Pick<Product, 'variants'>>(
  products: T[],
  enabledWeights: number[],
): T[] {
  return products
    .map((product) => ({
      ...product,
      // Only the standard sizes have on/off switches; custom sizes always show.
      variants: (product.variants ?? []).filter((variant) =>
        !(PACK_WEIGHTS as readonly number[]).includes(variant.weight_grams) || enabledWeights.includes(variant.weight_grams),
      ),
    }))
    .filter((product) => product.variants.length > 0 || isCombo(product as any))
}
