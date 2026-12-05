// Inventory lines shared by the Inventory page, the dashboard and stock alerts.
// A line is one stock number: the whole product when stock is shared across
// pack sizes (weight 0), or one pack size when each size has its own stock.
import type { Product } from '@/types'
import { isPerVariant } from './stock'

export type InventorySetting = { product_id: string; weight_grams: number; cost_price: number | null; low_stock_threshold: number | null }

export type InventoryLine = {
  key: string                 // `${productId}:${weight}`
  productId: string
  productName: string
  productActive: boolean
  weightGrams: number         // 0 = shared stock
  packLabel: string           // '' for shared stock
  stock: number
  threshold: number           // the level that counts as low
  customThreshold: number | null
  costPrice: number | null
  sellPrice: number | null    // lowest pack price for shared stock
  value: number | null        // stock × cost price
  status: 'out' | 'low' | 'ok'
}

export function packLabel(grams: number, label?: string) {
  const weight = grams === 1 ? 'combo of 4' : grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`
  return label?.trim() ? `${label.trim()} (${weight})` : weight
}

type ProductForInventory = Pick<Product, 'id' | 'name' | 'is_active' | 'stock_mode' | 'stock_qty' | 'variants'> & { archived_at?: string | null }

export function buildInventoryLines(products: ProductForInventory[], settings: InventorySetting[], defaultThreshold: number): InventoryLine[] {
  const byKey = new Map(settings.map((row) => [`${row.product_id}:${row.weight_grams}`, row]))
  const lines: InventoryLine[] = []
  for (const product of products) {
    if (product.archived_at) continue
    const entries = isPerVariant(product)
      ? product.variants.map((variant) => ({ weight: variant.weight_grams, label: packLabel(variant.weight_grams, variant.label), stock: Number(variant.stock_qty ?? 0), price: variant.price }))
      : [{ weight: 0, label: '', stock: Number(product.stock_qty ?? 0), price: product.variants.length ? Math.min(...product.variants.map((variant) => variant.price)) : null }]
    for (const entry of entries) {
      const key = `${product.id}:${entry.weight}`
      const setting = byKey.get(key)
      const customThreshold = setting?.low_stock_threshold ?? null
      const threshold = customThreshold ?? defaultThreshold
      const costPrice = setting?.cost_price === null || setting?.cost_price === undefined ? null : Number(setting.cost_price)
      const stock = Math.max(0, Math.floor(entry.stock) || 0)
      lines.push({
        key,
        productId: product.id,
        productName: product.name,
        productActive: product.is_active,
        weightGrams: entry.weight,
        packLabel: entry.label,
        stock,
        threshold,
        customThreshold,
        costPrice,
        sellPrice: entry.price,
        value: costPrice === null ? null : Math.round(costPrice * stock * 100) / 100,
        status: stock <= 0 ? 'out' : stock <= threshold ? 'low' : 'ok',
      })
    }
  }
  return lines
}

// Lines that an order of `items` has just pushed to (or below) their low level.
// `before` is the product snapshot taken before the stock was taken.
export function linesCrossingLow(
  before: ProductForInventory[],
  items: Array<{ product_id: string; variant_weight_grams: number; quantity: number }>,
  settings: InventorySetting[],
  defaultThreshold: number,
) {
  const taken = new Map<string, number>()
  const products = new Map(before.map((product) => [product.id, product]))
  for (const item of items) {
    const product = products.get(item.product_id)
    if (!product) continue
    const key = `${item.product_id}:${isPerVariant(product) ? item.variant_weight_grams : 0}`
    taken.set(key, (taken.get(key) ?? 0) + item.quantity)
  }
  return buildInventoryLines(before, settings, defaultThreshold)
    .filter((line) => taken.has(line.key))
    .map((line) => ({ ...line, stock: Math.max(0, line.stock - (taken.get(line.key) ?? 0)), stockBefore: line.stock }))
    .filter((line) => line.stockBefore > line.threshold && line.stock <= line.threshold)
}
