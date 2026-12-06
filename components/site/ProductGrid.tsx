'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Plus, ShoppingBag } from 'lucide-react'
import { useCart } from '@/lib/cart'
import { useCartNotifications } from '@/lib/cart-notifications'
import type { Product } from '@/types'
import { productUseLabel } from '@/lib/shop-discovery'
import FavoriteButton from './FavoriteButton'
import ShareButton from './ShareButton'
import { COMBO_SIZE, comboType, isCombo, namePicture } from '@/lib/combos'
import { useSiteConfig } from '@/lib/site-config-client'
import { isSoldOut, quantityInCart as countInCart, variantLabel, variantStock } from '@/lib/stock'
import styles from './Storefront.module.css'

const weight = (grams: number) => grams === 1 ? 'combo of 4' : grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`
const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value)
const slug = (product: Product) => product.slug || product.name.toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

function ProductCard({ product, comboCategoryIds = [] }: { product: Product; comboCategoryIds?: string[] }) {
  const combo = isCombo(product, comboCategoryIds)
  const titleArt = combo ? namePicture(product) : null
  const { business } = useSiteConfig()
  const priceSoon = combo && product.variants.length === 0
  const kicker = combo ? comboType(product) : null
  const bundle = combo ? product.bundle ?? [] : []
  const enquire = `https://wa.me/${business.whatsapp_number}?text=${encodeURIComponent(`Hi QMS, I would like to order ${product.name}.`)}`
  // Start on the first pack size that is in stock.
  const [selectedWeight, setSelectedWeight] = useState((product.variants.find(item => variantStock(product, item) > 0) ?? product.variants[0])?.weight_grams)
  const [feedback, setFeedback] = useState('')
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => { setHydrated(true) }, [])
  const addItem = useCart(state => state.addItem)
  const items = useCart(state => state.items)
  const { addNotification } = useCartNotifications()
  const variant = product.variants.find(item => item.weight_grams === selectedWeight) || product.variants[0]
  const quantityInCart = countInCart(items, product, variant)
  const soldOut = isSoldOut(product) || !variant
  const sizeSoldOut = !soldOut && variantStock(product, variant) <= 0
  const atLimit = hydrated && !sizeSoldOut && quantityInCart >= variantStock(product, variant)
  const href = `/product/${slug(product)}`

  function add() {
    const currentQuantity = countInCart(useCart.getState().items, product, variant)
    if (!variant || soldOut || currentQuantity >= variantStock(product, variant)) return
    addItem(product, variant)
    addNotification(product.name, product.image_url, variant.weight_grams, 1)
    setFeedback(`${weight(variant.weight_grams)} added to your cart.`)
  }

  return (
    <article className={`${styles.productCard} ${combo ? styles.comboCard : ''}`}>
      <FavoriteButton productId={product.id} productName={product.name} className={styles.favoriteButton} />
      <ShareButton path={href} title={product.name} text={combo ? `Check out the ${product.name} from QMS: 4 masalas in one box!` : `Check out this masala: ${product.name} from QMS, one of our favourites!`} className={styles.shareButton} />
      {combo ? (
        <Link href={href} className={styles.comboImage} aria-label={`Explore ${product.name}`}>
          {/* The whole picture at its own shape: never cropped. */}
          {product.image_url ? <Image src={product.image_url} alt={product.name} width={0} height={0} sizes="(max-width: 767px) 100vw, 50vw" style={{ width: '100%', height: 'auto' }} /> : <ShoppingBag size={64} aria-hidden="true" />}
          <span className={styles.comboRibbon}>{product.badge || 'Combo'}</span>
          {soldOut && !priceSoon && <span className={styles.productBadge}>Sold out</span>}
        </Link>
      ) : (
        <Link href={href} className={styles.productImage} aria-label={`Explore ${product.name}`}>
          {product.image_url ? <Image src={product.image_url} alt={product.name} fill sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw" className={styles.packImage} /> : <ShoppingBag size={64} aria-hidden="true" />}
          {soldOut && <span className={styles.productBadge}>Sold out</span>}
          <span className={styles.imageHint}>Explore blend ↗</span>
        </Link>
      )}
      <div className={styles.productBody}>
        <p className={styles.eyebrow}>{combo ? kicker || 'Combo Mania' : productUseLabel(product)}</p>
        <h3>{titleArt ? <Link href={href} className={styles.comboTitle}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={titleArt} alt={product.name} /></Link> : <Link href={href}>{product.name}</Link>}</h3>
        <p className={styles.productDescription}>{product.short_description || 'Find your next favourite flavour.'}</p>
        {combo && <p className={styles.comboCount}>{bundle.length || COMBO_SIZE} Products Inside</p>}
        {combo && bundle.length > 0 && <ul className={styles.comboChips} aria-label={`Included in ${product.name}`}>{bundle.map(item => <li key={item.slug} className={item.stock <= 0 ? styles.chipSoldOut : undefined}>{item.name}{item.stock <= 0 && <>{' '}<small>sold out</small></>}</li>)}</ul>}
        {priceSoon && <div className={styles.productBottom}><span className={styles.price}>Price coming soon</span><a href={enquire} target="_blank" rel="noopener noreferrer" className={styles.addButton}>Ask on WhatsApp</a></div>}
        {variant && !combo && <fieldset className={styles.weights}>
          <legend className={styles.srOnly}>Choose pack size for {product.name}</legend>
          {product.variants.map(option => <button type="button" key={option.weight_grams} aria-pressed={option.weight_grams === variant.weight_grams} disabled={soldOut} onClick={() => { setSelectedWeight(option.weight_grams); setFeedback('') }} title={variantStock(product, option) <= 0 ? 'Sold out' : undefined}>{variantLabel(option)}</button>)}
        </fieldset>}
        {!priceSoon && combo && <div className={styles.comboBottom}>
          <div className={styles.comboPriceRow}><span className={styles.price}>{variant ? money(variant.price) : 'Unavailable'}</span>{variant && variant.original_price > variant.price && <><del className={styles.oldPrice}>{money(variant.original_price)}</del><span className={styles.comboSave}>Save {money(variant.original_price - variant.price)}</span></>}</div>
          <div className={styles.comboActions}>
            <button type="button" className={styles.addButton} disabled={soldOut || sizeSoldOut || atLimit} onClick={add} aria-label={soldOut ? `${product.name} unavailable` : sizeSoldOut ? 'Sold out' : atLimit ? `Stock limit reached for ${product.name}` : `Add ${product.name} to cart`}><Plus size={17} aria-hidden="true" /><span>{soldOut || sizeSoldOut ? 'Sold out' : atLimit ? 'In cart' : 'Add to cart'}</span></button>
            <Link href={href} className={styles.comboView}>View details</Link>
          </div>
        </div>}
        {!priceSoon && !combo && <div className={styles.productBottom}>
          <div><span className={styles.price}>{variant ? money(variant.price) : 'Unavailable'}</span>{variant && variant.original_price > variant.price && <del className={styles.oldPrice}>{money(variant.original_price)}</del>}</div>
          <button type="button" className={styles.addButton} disabled={soldOut || sizeSoldOut || atLimit} onClick={add} aria-label={soldOut ? `${product.name} unavailable` : sizeSoldOut ? `${variant ? variantLabel(variant) : ''} sold out` : atLimit ? `Stock limit reached for ${product.name}` : `Add ${product.name}, ${variant ? weight(variant.weight_grams) : ''} to cart`}><Plus size={17} aria-hidden="true" /><span>{soldOut ? 'Unavailable' : sizeSoldOut ? 'Sold out' : atLimit ? 'In cart' : 'Add'}</span></button>
        </div>}
        <span className={styles.srOnly} role="status">{feedback}</span>
      </div>
    </article>
  )
}

export default function ProductGrid({ products, loading = false, comboCategoryIds = [] }: { products: Product[]; loading?: boolean; comboCategoryIds?: string[] }) {
  if (loading) return <div className={styles.productGrid} aria-busy="true" aria-label="Loading products">{Array.from({ length: 4 }, (_, index) => <div className={styles.skeleton} key={index} />)}</div>
  return <div className={styles.productGrid}>{products.map(product => <ProductCard key={product.id} product={product} comboCategoryIds={comboCategoryIds} />)}</div>
}
