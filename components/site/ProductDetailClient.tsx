'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowUpRight, Check, Minus, Plus, ShoppingBag, MessageCircle } from 'lucide-react'
import { useCart } from '@/lib/cart'
import { useCartNotifications } from '@/lib/cart-notifications'
import type { Product } from '@/types'
import { productUseLabel } from '@/lib/shop-discovery'
import FavoriteButton from './FavoriteButton'
import ShareButton from './ShareButton'
import { useSiteConfig } from '@/lib/site-config-client'
import { COMBO_SIZE, comboType, isCombo, namePicture, visibleAttributes } from '@/lib/combos'
import ProductMedia, { ProductThumbnails } from './ProductMedia'
import OutOfStockOverlay from './OutOfStockOverlay'
import { isSoldOut, quantityInCart, variantLabel, variantStock } from '@/lib/stock'
import styles from './ProductDetail.module.css'

const weight = (grams: number) => grams === 1 ? 'combo of 4' : grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`
const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value)

type RelatedRecipe = { name: string; slug: string; image: string | null; time: number | null }

export default function ProductDetailClient({ product, relatedRecipes = [] }: { product: Product; relatedRecipes?: RelatedRecipe[] }) {
  const [selected, setSelected] = useState(() => Math.max(0, product.variants.findIndex(item => variantStock(product, item) > 0)))
  const [quantity, setQuantity] = useState(1)
  const [mediaIndex, setMediaIndex] = useState(0)
  const gallery = [product.image_url, ...(product.images ?? [])].filter(Boolean)
  const attributes = visibleAttributes(product).filter(item => item.label?.trim() && item.value?.trim())
  const combo = isCombo(product)
  const priceSoon = combo && product.variants.length === 0
  const { business } = useSiteConfig()
  const kicker = combo ? comboType(product) : null
  const bundle = combo ? product.bundle ?? [] : []
  const titleArt = combo ? namePicture(product) : null
  const [hydrated, setHydrated] = useState(false)
  const [feedback, setFeedback] = useState('')
  const items = useCart(state => state.items)
  const addItem = useCart(state => state.addItem)
  const { addNotification } = useCartNotifications()
  const router = useRouter()
  useEffect(() => { setHydrated(true) }, [])
  const variant = product.variants[selected] || product.variants[0]
  const inCart = hydrated ? quantityInCart(items, product, variant) : 0
  const remaining = Math.max(0, variantStock(product, variant) - inCart)
  const unavailable = isSoldOut(product) || !variant || variantStock(product, variant) <= 0
  const count = Math.min(quantity, Math.max(1, remaining))
  const disabled = !hydrated || unavailable || remaining < 1
  const label = unavailable ? 'Currently unavailable' : remaining < 1 ? 'Stock limit reached' : 'Add to cart'

  function add(checkout = false) {
    // Recheck the current store so repeated taps cannot exceed displayed stock.
    const current = quantityInCart(useCart.getState().items, product, variant)
    if (disabled || !variant || current + count > variantStock(product, variant)) return
    for (let i = 0; i < count; i++) addItem(product, variant)
    setFeedback(`${count} × ${weight(variant.weight_grams)} added to your cart.`)
    addNotification(product.name, product.image_url, variant.weight_grams, count)
    if (checkout) router.push('/order')
  }

  return <div className={styles.page}>
    <div className={styles.container}>
      <Link href="/shop" className={styles.back}><ArrowLeft size={16} /> Back to all spices</Link>
      <div className={styles.layout}>
        <div className={styles.mediaColumn}>
        <div className={`${styles.gallery} ${combo ? styles.comboGallery : ''}`}>
          <div className={styles.halo} aria-hidden="true" />
          <FavoriteButton productId={product.id} productName={product.name} className={styles.favoriteButton} />
          {gallery.length ? (combo ? <Image key={gallery[mediaIndex]} src={gallery[mediaIndex] ?? gallery[0]} alt={`${product.name}, photo ${mediaIndex + 1}`} width={0} height={0} priority sizes="(max-width: 767px) 92vw, 52vw" style={{ width: '100%', height: 'auto' }} className={styles.comboPack} /> : <Image key={gallery[mediaIndex]} src={gallery[mediaIndex] ?? gallery[0]} alt={`${product.name}, photo ${mediaIndex + 1}`} fill priority sizes="(max-width: 767px) 90vw, 45vw" className={styles.pack} /> ) : <ShoppingBag size={72} aria-label="Product image unavailable" />}
          {isSoldOut(product) && !priceSoon && <OutOfStockOverlay />}
          <span className={styles.galleryLabel}>QMS</span>
        </div>
        <ProductThumbnails images={gallery} selected={mediaIndex} onSelect={setMediaIndex} name={product.name} />
        <ProductMedia videoUrl={product.video_url} name={product.name} />
        </div>
        <div className={styles.details}>
          <p className={styles.eyebrow}>{combo ? kicker || 'Combo Mania' : productUseLabel(product)}</p>
          <div className={styles.titleRow}>
            <h1>{titleArt ? <>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={titleArt} alt={product.name} className={styles.titleArt} /></> : product.name}</h1>
            <ShareButton path={`/product/${product.slug}`} title={product.name} text={combo ? `Check out the ${product.name} from QMS: 4 masalas in one box!` : `Check out this masala: ${product.name} from QMS, one of our favourites!`} className={styles.shareButton} label="Share" showLabel />
          </div>
          <p className={styles.description}>{product.description}</p>
          <div className={styles.atGlance} aria-label="Product overview"><span>Made for <strong>{product.short_description || product.name}</strong></span><span>Pack choices <strong>{product.variants.length ? product.variants.map(item => variantLabel(item)).join(' · ') : 'Combo box (details coming soon)'}</strong></span></div>
          {priceSoon ? <>
          <div className={styles.price}><strong>Price coming soon</strong></div>
          <p className={styles.availability}>This combo is being packed. Message us to order it now.</p>
          <a href={`https://wa.me/${business.whatsapp_number}?text=${encodeURIComponent(`Hi QMS, I would like to order ${product.name}.`)}`} target="_blank" rel="noopener noreferrer" className={`royal-button ${styles.enquire}`}><MessageCircle size={18} aria-hidden="true" /> Order on WhatsApp</a>
          </> : <>
          <div className={styles.price}><strong>{variant ? money(variant.price) : 'Unavailable'}</strong>{variant && variant.original_price > variant.price && <del>{money(variant.original_price)}</del>}</div>
          <p className={styles.availability}>{isSoldOut(product) ? 'This blend is currently unavailable.' : unavailable ? 'This pack size is sold out. Try another size.' : remaining < 1 ? 'All available packs are already in your cart.' : 'Available to order'}</p>
          {isSoldOut(product) && <a className={styles.notify} href={`https://wa.me/${business.whatsapp_number}?text=${encodeURIComponent(`Hi QMS, please let me know when ${product.name} is back in stock.`)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true" /> Tell me when it&apos;s back</a>}
          {combo && bundle.length > 0 && <section className={styles.bundle} aria-labelledby="bundle-title"><h2 id="bundle-title">In this combo ({bundle.length || COMBO_SIZE} products)</h2><ul>{bundle.map(item => <li key={item.slug} className={item.stock <= 0 ? styles.bundleOut : undefined}>{item.image_url ? <Image src={item.image_url} alt="" width={48} height={48} className={styles.bundleImage} /> : null}<Link href={`/product/${item.slug}`}>{item.name}</Link>{item.stock <= 0 && <small>Sold out</small>}</li>)}</ul></section>}
          {variant && combo && <p className={styles.comboPackText}>Pack: <strong>{variantLabel(variant)}</strong></p>}
          {variant && !combo && <fieldset className={styles.sizes}><legend>Choose your pack</legend><div>{product.variants.map((option, index) => <button type="button" key={option.weight_grams} aria-pressed={selected === index} disabled={isSoldOut(product)} onClick={() => { setSelected(index); setFeedback(''); setQuantity(1) }}><span>{variantLabel(option)}</span><small>{variantStock(product, option) > 0 ? money(option.price) : 'Sold out'}</small>{selected === index && <Check size={16} aria-hidden="true" />}</button>)}</div></fieldset>}
          <div className={styles.purchase}>
            <div className={styles.quantity} aria-label="Quantity">
              <button type="button" aria-label="Decrease quantity" disabled={count <= 1 || disabled} onClick={() => setQuantity(count - 1)}><Minus size={18} /></button>
              <output aria-label="Selected quantity">{count}</output>
              <button type="button" aria-label="Increase quantity" disabled={count >= remaining || disabled} onClick={() => setQuantity(count + 1)}><Plus size={18} /></button>
            </div>
            <button type="button" className="royal-button" disabled={disabled} onClick={() => add()}><ShoppingBag size={18} />{label}</button>
          </div>
          <button type="button" className={`royal-button-secondary ${styles.checkout}`} disabled={disabled} onClick={() => add(true)}>Add &amp; continue to checkout</button>
          </>}
          <p role="status" className={styles.feedback}>{feedback}</p>
          <div className={styles.orderNote}><MessageCircle size={20} aria-hidden="true" /><p><strong>Know the full cost before confirming.</strong> The price above is for the spice pack. Delivery availability, charge and timing are quoted on WhatsApp after you send your order request. No payment is collected here.</p></div>
          {relatedRecipes[0] && <Link href={`/recipes/${relatedRecipes[0].slug}`} className={styles.recipePrompt}><span><small>FROM PACK TO PLATE</small><strong>Make {relatedRecipes[0].name}</strong><em>{relatedRecipes[0].time ? `${relatedRecipes[0].time} min recipe` : 'See the recipe'}</em></span><ArrowUpRight size={20} aria-hidden="true" /></Link>}
          <div className={styles.accordions}>
            <details><summary>Delivery &amp; ordering</summary><p>Delivery availability, charges and timing are confirmed by our team on WhatsApp after you submit your order.</p><Link href="/contact">Ask about your delivery area →</Link></details>
            {attributes.length > 0 && <details open><summary>Product details</summary><dl className="grid grid-cols-[minmax(110px,auto)_1fr] gap-x-4 gap-y-2 text-sm">{attributes.map(item => <div key={item.label} className="contents"><dt className="font-semibold">{item.label}</dt><dd className="whitespace-pre-line">{item.value}</dd></div>)}</dl></details>}
            <details><summary>Ingredients, allergens &amp; storage</summary><p>Keep sealed in a cool, dry place. The full ingredient list, allergen details and best-before date are printed on the pack. Please ask our team for the current label before ordering if you need to check an ingredient or allergen.</p><Link href="/contact">Ask about this pack →</Link></details>
            <details><summary>Need a little inspiration?</summary><p>Find ideas for your next meal in our recipe collection.</p><Link href="/recipes">Explore recipes →</Link></details>
          </div>
        </div>
      </div>
      {relatedRecipes.length > 0 && <section className={styles.recipeSection} aria-labelledby="product-recipes-title"><p className={styles.eyebrow}>From this pack to your plate</p><h2 id="product-recipes-title">A reason to get cooking.</h2><div className={styles.recipeGrid}>{relatedRecipes.map(recipe => <Link key={recipe.slug} href={`/recipes/${recipe.slug}`} className={styles.recipeCard}>{recipe.image && <span className={styles.recipeImage}><Image src={recipe.image} alt="" fill sizes="(max-width: 767px) 85vw, 30vw" /></span>}<span className={styles.recipeText}><strong>{recipe.name}</strong><small>{recipe.time ? `${recipe.time} min · ` : ''}See recipe ↗</small></span></Link>)}</div></section>}
      <section className={styles.more}><div><p className={styles.eyebrow}>Keep exploring</p><h2>Your next favourite is waiting.</h2></div><Link href="/shop" className="royal-button-secondary">Shop all spices</Link></section>
    </div>
    {!priceSoon && <div className={styles.sticky}><div><small>{variant ? weight(variant.weight_grams) : 'Pack unavailable'} · {count} pack{count === 1 ? '' : 's'}</small><strong>{variant ? money(variant.price * count) : 'Unavailable'}</strong></div><button type="button" className="royal-button" disabled={disabled} onClick={() => add()}><ShoppingBag size={18} />{label}</button></div>}
  </div>
}
