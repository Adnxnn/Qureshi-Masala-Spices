'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react'
import { useCart } from '@/lib/cart'
import { useCartDrawer } from '@/lib/cart-drawer'
import { useSiteConfig } from '@/lib/site-config-client'
import { isCombo } from '@/lib/combos'
import { remainingStock, variantLabel } from '@/lib/stock'
import styles from './Navigation.module.css'

const money = (value: number) => `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

// "Your bag" side drawer: review items, change quantities, then go to the
// delivery details on the checkout page.
export default function CartDrawer() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])
  const router = useRouter()
  const pathname = usePathname()
  const { open, hide } = useCartDrawer()
  const { items, updateQty, removeItem, discountPreview } = useCart()
  const { business } = useSiteConfig()

  const count = items.reduce((sum, item) => sum + item.quantity, 0)
  const subtotal = items.reduce((sum, item) => sum + item.variant.price * item.quantity, 0)
  const afterOffers = Math.max(0, subtotal - (discountPreview || 0))
  const minimum = Number(business.minimum_order_amount) || 0
  const short = Math.max(0, Math.ceil(minimum - afterOffers))
  const progress = minimum > 0 ? Math.min(100, Math.round((afterOffers / minimum) * 100)) : 100

  // Keep the <dialog> in step with the store.
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) {
      element.showModal()
      document.body.style.overflow = 'hidden'
    } else if (!open && element.open) {
      element.close()
    }
  }, [open])

  useEffect(() => {
    const element = dialog.current
    const onClose = () => { document.body.style.overflow = ''; hide() }
    element?.addEventListener('close', onClose)
    return () => element?.removeEventListener('close', onClose)
  }, [hide])

  // Close when the page changes.
  useEffect(() => { hide() }, [pathname, hide])

  function checkout() {
    hide()
    router.push('/order?step=details')
  }

  return (
    <dialog ref={dialog} className={`${styles.dialog} ${styles.cartDialog}`} aria-labelledby="cart-drawer-title" onClick={(event) => { if (event.target === event.currentTarget) hide() }}>
      {mounted && <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <h2 id="cart-drawer-title"><ShoppingBag size={20} aria-hidden="true" /> Your bag{count ? ` (${count})` : ''}</h2>
          <button type="button" onClick={hide} aria-label="Close your bag"><X /></button>
        </div>

        {items.length === 0 ? (
          <div className={styles.cartEmpty}>
            <ShoppingBag size={44} aria-hidden="true" />
            <h3>Your bag is empty</h3>
            <p>Add a masala you love and it will show up here.</p>
            <Link href="/shop" onClick={hide} className={styles.primary}>Shop spices <ArrowRight size={18} /></Link>
          </div>
        ) : (
          <>
            {minimum > 0 && (
              <div className={styles.cartProgress} aria-live="polite">
                <p>{short > 0 ? <>Add <strong>{money(short)}</strong> more to place your order</> : <>🎉 You can place your order</>}</p>
                <div className={styles.cartBar} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Minimum order progress"><span style={{ width: `${progress}%` }} /></div>
              </div>
            )}

            <ul className={styles.cartItems}>
              {items.map((item) => {
                const canAdd = remainingStock(items, item.product, item.variant) > 0
                const combo = isCombo(item.product)
                const packs = item.product.bundle ?? []
                return (
                  <li key={`${item.product.id}-${item.variant.weight_grams}`} className={styles.cartItem}>
                    <div className={styles.cartThumb}>
                      {item.product.image_url ? <Image src={item.product.image_url} alt="" fill sizes="72px" /> : <ShoppingBag size={24} aria-hidden="true" />}
                    </div>
                    <div className={styles.cartInfo}>
                      <h3><Link href={`/product/${item.product.slug}`} onClick={hide}>{item.product.name}</Link></h3>
                      {combo && <p className={styles.cartComboNames}>{packs.length > 0 ? `${packs.length} products inside: ${packs.map((pack) => pack.name).join(', ')}` : '4 products inside'}</p>}
                      <p>{combo ? 'Combo · 4 packs' : variantLabel(item.variant)} · {money(item.variant.price)}</p>
                      <div className={styles.quantity}>
                        <button type="button" aria-label={`One less ${item.product.name}`} onClick={() => updateQty(item.product.id, item.variant.weight_grams, item.quantity - 1)}><Minus size={16} /></button>
                        <span aria-label="Quantity">{item.quantity}</span>
                        <button type="button" aria-label={`One more ${item.product.name}`} disabled={!canAdd} onClick={() => updateQty(item.product.id, item.variant.weight_grams, item.quantity + 1)}><Plus size={16} /></button>
                      </div>
                    </div>
                    <div className={styles.cartRight}>
                      <strong>{money(item.variant.price * item.quantity)}</strong>
                      <button type="button" className={styles.cartRemove} aria-label={`Remove ${item.product.name}`} onClick={() => removeItem(item.product.id, item.variant.weight_grams)}><Trash2 size={16} /></button>
                    </div>
                  </li>
                )
              })}
            </ul>

            <div className={styles.cartFoot}>
              <div><span>Subtotal</span><strong>{money(subtotal)}</strong></div>
              {discountPreview > 0 && <div className={styles.cartSaving}><span>Offers</span><span>−{money(discountPreview)}</span></div>}
              <p>Coupons and delivery details come next. You can still change your bag there.</p>
              <button type="button" onClick={checkout} disabled={short > 0} className={styles.primary}>
                {short > 0 ? `Add ${money(short)} more to continue` : <>Continue to checkout <ArrowRight size={18} /></>}
              </button>
              <button type="button" onClick={hide} className={styles.cartKeep}>Keep shopping</button>
            </div>
          </>
        )}
      </div>}
    </dialog>
  )
}
