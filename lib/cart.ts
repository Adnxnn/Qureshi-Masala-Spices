'use client'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CartItem, Product, ProductVariant } from '@/types'

// Only the entered coupon code is stored. Discounts are always worked out by
// the server (previewCartTotals / placeOrder).
export type AppliedCoupon = { code: string }

type CartStore = {
  items: CartItem[]
  appliedPromoCode: AppliedCoupon | null
  // Last discount the server calculated for this bag (for the minimum-order prompt).
  discountPreview: number
  setDiscountPreview: (amount: number) => void
  addItem: (product: Product, variant: ProductVariant) => void
  removeItem: (productId: string, weight: number) => void
  updateQty: (productId: string, weight: number, qty: number) => void
  clearCart: () => void
  applyPromoCode: (coupon: AppliedCoupon | null) => void
  totalItems: () => number
  totalAmount: () => number
}

// Helper to get a unique key for cart items
const getCartItemKey = (productId: string, weight: number) => `${productId}-${weight}`

export const useCart = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      appliedPromoCode: null,
      discountPreview: 0,
      setDiscountPreview: (amount) => set({ discountPreview: Math.max(0, Number(amount) || 0) }),

      addItem: (product, variant) => {
        const key = getCartItemKey(product.id, variant.weight_grams)
        const existing = get().items.find(i => 
          getCartItemKey(i.product.id, i.variant.weight_grams) === key
        )
        if (existing) {
          set(s => ({
            items: s.items.map(i =>
              getCartItemKey(i.product.id, i.variant.weight_grams) === key 
                ? { ...i, quantity: i.quantity + 1 } 
                : i
            )
          }))
        } else {
          set(s => ({ items: [...s.items, { product, variant, quantity: 1 }] }))
        }
      },

      removeItem: (productId, weight) =>
        set(s => ({ 
          items: s.items.filter(i => 
            getCartItemKey(i.product.id, i.variant.weight_grams) !== getCartItemKey(productId, weight)
          ) 
        })),

      updateQty: (productId, weight, qty) => {
        const key = getCartItemKey(productId, weight)
        if (qty <= 0) { 
          get().removeItem(productId, weight); 
          return 
        }
        set(s => ({
          items: s.items.map(i =>
            getCartItemKey(i.product.id, i.variant.weight_grams) === key 
              ? { ...i, quantity: qty } 
              : i
          )
        }))
      },

      clearCart: () => set({ items: [], appliedPromoCode: null, discountPreview: 0 }),

      applyPromoCode: (coupon) => set({ appliedPromoCode: coupon?.code ? { code: coupon.code } : null }),

      totalItems: () => get().items.reduce((sum, i) => sum + i.quantity, 0),

      totalAmount: () =>
        get().items.reduce((sum, i) => sum + i.variant.price * i.quantity, 0),
    }),
    { name: 'qureshis-cart-v2' }
  )
)
