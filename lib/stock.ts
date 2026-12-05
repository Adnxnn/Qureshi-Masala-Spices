// Stock rules shared by the storefront, cart and checkout.
// - 'shared': one stock number (product.stock_qty) covers every pack size.
// - 'per_variant': each pack size has its own variant.stock_qty.

import type { CartItem, Product, ProductVariant } from '@/types'

export function isPerVariant(product: Pick<Product, 'stock_mode'>) {
  return product.stock_mode === 'per_variant'
}

export function variantStock(product: Pick<Product, 'stock_mode' | 'stock_qty'>, variant: ProductVariant | undefined) {
  if (!variant) return 0
  return isPerVariant(product) ? Math.max(0, Number(variant.stock_qty ?? 0)) : Math.max(0, Number(product.stock_qty ?? 0))
}

// How many of this pack are already in the cart, counted the way stock is held.
export function quantityInCart(items: CartItem[], product: Pick<Product, 'id' | 'stock_mode'>, variant: ProductVariant | undefined) {
  return items
    .filter((item) => item.product.id === product.id && (!isPerVariant(product) || item.variant.weight_grams === variant?.weight_grams))
    .reduce((sum, item) => sum + item.quantity, 0)
}

// Packs of this product used up by combos in the cart.
function usedByCombos(items: CartItem[], productId: string) {
  return items
    .filter((item) => item.product.id !== productId && item.product.bundle?.some((pack) => pack.id === productId))
    .reduce((sum, item) => sum + item.quantity, 0)
}
// How many more of this combo can be added: every pack inside must still be
// available after the packs bought on their own and the packs used by combos
// already in the cart (this combo included).
export function comboRemaining(items: CartItem[], product: Product) {
  const own = Math.max(0, Math.max(0, Number(product.stock_qty ?? 0)) - items.filter((item) => item.product.id === product.id).reduce((sum, item) => sum + item.quantity, 0))
  const bundle = (product.bundle ?? []).filter((pack) => pack.id)
  if (bundle.length === 0) return own
  const combosInCart = items.filter((item) => item.product.bundle?.length)
  const packLimits = bundle.map((pack) => {
    const alone = items.filter((item) => item.product.id === pack.id).reduce((sum, item) => sum + item.quantity, 0)
    const inCombos = combosInCart
      .filter((item) => item.product.bundle?.some((other) => other.id === pack.id))
      .reduce((sum, item) => sum + item.quantity, 0)
    return Math.max(0, Math.max(0, Number(pack.stock) || 0) - alone - inCombos)
  })
  return Math.min(own, ...packLimits)
}
export function remainingStock(items: CartItem[], product: Product, variant: ProductVariant | undefined) {
  if (product.bundle?.length) return comboRemaining(items, product)
  const used = isPerVariant(product) ? 0 : usedByCombos(items, product.id)
  return Math.max(0, variantStock(product, variant) - quantityInCart(items, product, variant) - used)
}

export function isSoldOut(product: Product) {
  if (!product.is_active || product.variants.length === 0) return true
  return isPerVariant(product) ? product.variants.every((variant) => variantStock(product, variant) <= 0) : product.stock_qty <= 0
}

export function variantLabel(variant: ProductVariant) {
  if (variant.weight_grams === 1) return variant.label?.trim() || 'combo of 4'
  const weight = variant.weight_grams >= 1000 ? `${variant.weight_grams / 1000} kg` : `${variant.weight_grams} g`
  return variant.label?.trim() ? `${variant.label.trim()} · ${weight}` : weight
}
