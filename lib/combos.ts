// Combo Mania: products sold as a set of packs.
// A product is a combo when it has the search word "combo" (Admin → Products →
// "This is a combo" tick box) or is in a category whose web address is "combo-mania".
// Combos can show a "name picture" (title artwork) instead of the plain name;
// it is stored as a product fact with the title below and never shown as a fact.
import type { Product } from '@/types'

export const COMBO_TAG = 'combo'
export const COMBO_CATEGORY_SLUG = 'combo-mania'
export const NAME_PICTURE_LABEL = 'Name picture'

// Only our own pictures or uploads to our storage (next/image allows these).
const SAFE_IMAGE = /^\/images\/[^"<>\\]+$|^https:\/\/[a-z0-9]{20}\.supabase\.co\/storage\/v1\/object\/public\/[^"<>\\\s]+$/

export function isCombo(product: Pick<Product, 'tags' | 'category_ids'>, comboCategoryIds: string[] = []) {
  if ((product.tags ?? []).some((tag) => tag.toLowerCase() === COMBO_TAG || tag.toLowerCase() === COMBO_CATEGORY_SLUG)) return true
  return (product.category_ids ?? []).some((id) => comboCategoryIds.includes(id))
}

export function namePicture(product: Pick<Product, 'attributes'>): string | null {
  const value = (product.attributes ?? []).find((item) => item.label.trim().toLowerCase() === NAME_PICTURE_LABEL.toLowerCase())?.value?.trim()
  return value && SAFE_IMAGE.test(value) ? value : null
}

// Product facts customers should see (without the name picture).
export function visibleAttributes(product: Pick<Product, 'attributes'>) {
  return (product.attributes ?? []).filter((item) => item.label.trim().toLowerCase() !== NAME_PICTURE_LABEL.toLowerCase())
}
