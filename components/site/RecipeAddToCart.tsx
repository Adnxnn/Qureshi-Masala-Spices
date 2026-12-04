'use client'
import { ShoppingBag } from 'lucide-react'
import { useCart } from '@/lib/cart'
import { useCartNotifications } from '@/lib/cart-notifications'
import { quantityInCart, variantStock } from '@/lib/stock'
import type { Product, ProductVariant } from '@/types'
export default function RecipeAddToCart({ product, variant }: { product: Product; variant: ProductVariant }) {
  const addItem = useCart(state => state.addItem)
  const inCart = useCart(state => quantityInCart(state.items, product, variant))
  const { addNotification } = useCartNotifications()
  const unavailable = !product.is_active || inCart >= variantStock(product, variant)
  const handleAdd = () => {
    const current = quantityInCart(useCart.getState().items, product, variant)
    if (!product.is_active || current >= variantStock(product, variant)) return
    addItem(product, variant)
    addNotification(product.name, product.image_url, variant.weight_grams, 1)
  }
  return (
    <button
      onClick={handleAdd}
      disabled={unavailable}
      className="royal-button w-full px-6 py-3 text-[10px] sm:text-xs"
    >
      <ShoppingBag size={14} />
      {unavailable ? 'Unavailable' : 'Add to cart'}
    </button>
  )
}
