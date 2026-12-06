// Combo Mania: products sold as a set of packs.
// A product is a combo when it has the search word "combo" (Admin -> Products ->
// "This is a combo" tick box) or is in a category whose web address is "combo-mania".
//
// Combo details are stored as hidden product facts (attributes), so no
// database change is needed and the owner edits them in Admin -> Products:
//   "Name picture"  title artwork shown instead of the plain name
//   "Combo packs"   web addresses (slugs) of the products inside, comma separated
//   "Combo type"    small heading on the card, e.g. "Chicken Special"
// A combo has one price row (variant) whose weight is COMBO_WEIGHT; that
// number only identifies the combo row and is shown as "combo of 4".
import type { ComboItem, Product } from '@/types'
import { AVAILABILITY_LABEL, isMarkedOutOfStock } from './stock'
export const COMBO_TAG = 'combo'
export const COMBO_CATEGORY_SLUG = 'combo-mania'
export const NAME_PICTURE_LABEL = 'Name picture'
export const COMBO_PACKS_LABEL = 'Combo packs'
export const COMBO_TYPE_LABEL = 'Combo type'
export const COMBO_WEIGHT = 1
export const COMBO_SIZE = 4
const HIDDEN_LABELS = [NAME_PICTURE_LABEL, COMBO_PACKS_LABEL, COMBO_TYPE_LABEL, AVAILABILITY_LABEL].map((label) => label.toLowerCase())
// Only our own pictures or uploads to our storage (next/image allows these).
const SAFE_IMAGE = /^\/images\/[^"<>\\]+$|^https:\/\/[a-z0-9]{20}\.supabase\.co\/storage\/v1\/object\/public\/[^"<>\\\s]+$/
export function isCombo(product: Pick<Product, 'tags' | 'category_ids'>, comboCategoryIds: string[] = []) {
  if ((product.tags ?? []).some((tag) => tag.toLowerCase() === COMBO_TAG || tag.toLowerCase() === COMBO_CATEGORY_SLUG)) return true
  return (product.category_ids ?? []).some((id) => comboCategoryIds.includes(id))
}
function fact(product: Pick<Product, 'attributes'>, label: string) {
  return (product.attributes ?? []).find((item) => item.label.trim().toLowerCase() === label.toLowerCase())?.value?.trim() ?? ''
}
export function namePicture(product: Pick<Product, 'attributes'>): string | null {
  const value = fact(product, NAME_PICTURE_LABEL)
  return value && SAFE_IMAGE.test(value) ? value : null
}
export function comboType(product: Pick<Product, 'attributes'>): string | null {
  return fact(product, COMBO_TYPE_LABEL).slice(0, 40) || null
}
// Slugs of the products inside the combo, in the order the owner chose.
export function comboSlugs(product: Pick<Product, 'attributes'>): string[] {
  return Array.from(new Set(fact(product, COMBO_PACKS_LABEL).split(',').map((slug) => slug.trim().toLowerCase()).filter((slug) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)))).slice(0, 8)
}
// Product facts customers should see (without the hidden combo details).
export function visibleAttributes(product: Pick<Product, 'attributes'>) {
  return (product.attributes ?? []).filter((item) => !HIDDEN_LABELS.includes(item.label.trim().toLowerCase()))
}
// A combo with any fish pack counts as "fish & chicken".
export function comboHasFish(product: Pick<Product, 'bundle' | 'attributes'>) {
  const slugs = product.bundle?.length ? product.bundle.map((item) => item.slug) : comboSlugs(product)
  return slugs.some((slug) => slug.startsWith('fish-'))
}
type StockSource = Pick<Product, 'id' | 'slug' | 'name' | 'image_url' | 'stock_qty' | 'is_active'> & { archived_at?: string | null; attributes?: Product['attributes'] }
// Adds `bundle` to each combo and caps its stock at the lowest stock of the
// packs inside, so a combo sells out as soon as one of its packs does.
// `pool` must contain the products inside (all active products is fine).
export function attachBundles<T extends Product>(products: T[], pool: StockSource[]): T[] {
  const bySlug = new Map(pool.map((item) => [item.slug, item]))
  return products.map((product) => {
    if (!isCombo(product)) return product
    const slugs = comboSlugs(product)
    if (slugs.length === 0) return product
    const bundle: ComboItem[] = slugs.map((slug) => {
      const item = bySlug.get(slug)
      const stock = item && item.is_active && !item.archived_at && !isMarkedOutOfStock(item) ? Math.max(0, Number(item.stock_qty) || 0) : 0
      return { id: item?.id ?? '', slug, name: item?.name ?? slug.replace(/-/g, ' '), image_url: item?.image_url ?? '', stock }
    })
    const lowest = Math.min(...bundle.map((item) => (item.id ? item.stock : 0)))
    if (isMarkedOutOfStock(product)) return { ...product, bundle, stock_qty: 0 }
    return { ...product, bundle, stock_qty: Math.max(0, Math.min(Number(product.stock_qty) || 0, lowest)) }
  })
}
