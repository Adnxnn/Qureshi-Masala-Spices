'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Plus, ShoppingBag } from 'lucide-react'
import { useCart } from '@/lib/cart'
import { useCartNotifications } from '@/lib/cart-notifications'
import { COMBO_SIZE, comboType } from '@/lib/combos'
import OutOfStockOverlay from './OutOfStockOverlay'
import { isSoldOut, remainingStock, variantStock } from '@/lib/stock'
import type { Product, ProductVariant } from '@/types'
import styles from './SpotlightCarousel.module.css'

const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value)
const pad = (value: number) => String(value).padStart(2, '0')
const slugOf = (product: Product) => product.slug || product.name.toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const AUTOPLAY_MS = 5000

// The variant a one-tap add uses: the cheapest pack that is still in stock.
function pickVariant(product: Product): ProductVariant | undefined {
  const inStock = product.variants.filter(item => variantStock(product, item) > 0)
  const pool = inStock.length > 0 ? inStock : product.variants
  return [...pool].sort((a, b) => a.price - b.price)[0]
}

function Slide({ product, variant, active, index, onFocusSlide }: { product: Product; variant: 'single' | 'combo'; active: boolean; index: number; onFocusSlide: (index: number) => void }) {
  const combo = variant === 'combo'
  const addItem = useCart(state => state.addItem)
  const items = useCart(state => state.items)
  const { addNotification } = useCartNotifications()
  const [hydrated, setHydrated] = useState(false)
  const [feedback, setFeedback] = useState('')
  useEffect(() => { setHydrated(true) }, [])

  const chosen = pickVariant(product)
  const priceSoon = combo && product.variants.length === 0
  const soldOut = !priceSoon && (isSoldOut(product) || !chosen)
  const atLimit = hydrated && !soldOut && !!chosen && remainingStock(items, product, chosen) <= 0
  const href = `/product/${slugOf(product)}`
  const bundle = combo ? product.bundle ?? [] : []
  const hasDiscount = !!chosen && chosen.original_price > chosen.price

  function add() {
    if (!chosen || soldOut) return
    if (remainingStock(useCart.getState().items, product, chosen) <= 0) return
    addItem(product, chosen)
    addNotification(product.name, product.image_url, chosen.weight_grams, 1)
    setFeedback(`${product.name} added to your cart.`)
  }

  const addLabel = soldOut ? 'Sold out' : atLimit ? 'In cart' : 'Add to cart'
  const addButton = chosen && !priceSoon ? (
    <button type="button" className={styles.add} disabled={soldOut || atLimit} onClick={add} tabIndex={active ? 0 : -1}
      aria-label={soldOut ? `${product.name} sold out` : atLimit ? `Stock limit reached for ${product.name}` : `Add ${product.name} to cart`}>
      {!soldOut && <Plus size={16} aria-hidden="true" />}<span>{addLabel}</span>
    </button>
  ) : null

  return (
    <li className={`${styles.slide} ${combo ? styles.comboSlide : styles.singleSlide} ${active ? styles.active : ''}`}
      aria-roledescription="slide" aria-label={`${index + 1}: ${product.name}`} onFocus={() => onFocusSlide(index)}>
      <article className={styles.card}>
        {combo ? (
          <Link href={href} className={styles.comboArt} tabIndex={active ? 0 : -1} aria-label={`Explore ${product.name}`}>
            {product.image_url ? <Image src={product.image_url} alt={product.name} width={1800} height={660} sizes="(max-width: 639px) 88vw, 560px" className={styles.comboImg} /> : <ShoppingBag size={56} aria-hidden="true" />}
            {product.badge && <span className={styles.ribbon}>{product.badge}</span>}
            <span className={styles.stamp}>{bundle.length || COMBO_SIZE} in 1</span>
            {soldOut && <OutOfStockOverlay />}
          </Link>
        ) : (
          <Link href={href} className={styles.art} style={{ ['--accent' as string]: product.accent_color || '#f2b53a' }} tabIndex={active ? 0 : -1} aria-label={`Explore ${product.name}`}>
            {product.image_url ? <Image src={product.image_url} alt={product.name} fill sizes="(max-width: 639px) 78vw, 320px" className={styles.packImg} /> : <ShoppingBag size={56} aria-hidden="true" />}
            {product.badge && <span className={styles.ribbon}>{product.badge}</span>}
            {soldOut && <OutOfStockOverlay />}
          </Link>
        )}
        <div className={styles.body}>
          {combo && <p className={styles.kicker}>{comboType(product) || 'Combo Mania'}</p>}
          <h3 className={styles.name}><Link href={href} tabIndex={active ? 0 : -1}>{product.name}</Link></h3>
          {!combo && <p className={styles.desc}>{product.short_description || 'Find your next favourite flavour.'}</p>}
          {combo && bundle.length > 0 && <ul className={styles.chips} aria-label={`Included in ${product.name}`}>{bundle.map(item => <li key={item.slug} className={item.stock <= 0 ? styles.chipOut : undefined}>{item.name}</li>)}</ul>}
          <div className={styles.foot}>
            {priceSoon ? <span className={styles.soon}>Price coming soon</span> : chosen ? (
              <div className={styles.priceRow}>
                <span className={styles.price}>{!combo && product.variants.length > 1 && <small>from </small>}{money(chosen.price)}</span>
                {hasDiscount && <del className={styles.mrp}>{money(chosen.original_price)}</del>}
                {combo && hasDiscount && <span className={styles.save}>Save {money(chosen.original_price - chosen.price)}</span>}
              </div>
            ) : null}
            {(addButton || combo) && !priceSoon && (
              <div className={styles.actions}>
                {addButton}
                {combo && <Link href={href} className={styles.view} tabIndex={active ? 0 : -1}>View details</Link>}
              </div>
            )}
            {priceSoon && <Link href={href} className={styles.view} tabIndex={active ? 0 : -1}>View details</Link>}
          </div>
          <span className={styles.srOnly} role="status">{feedback}</span>
        </div>
      </article>
    </li>
  )
}

export default function SpotlightCarousel({ products, variant }: { products: Product[]; variant: 'single' | 'combo' }) {
  const trackRef = useRef<HTMLUListElement>(null)
  const frame = useRef(0)
  const paused = useRef(false)
  const reduced = useRef(false)
  const [active, setActive] = useState(0)
  const count = products.length

  const measure = useCallback(() => {
    const track = trackRef.current
    if (!track) return
    const middle = track.scrollLeft + track.clientWidth / 2
    let best = 0
    let bestDistance = Infinity
    Array.from(track.children).forEach((child, index) => {
      const slide = child as HTMLElement
      const distance = Math.abs(slide.offsetLeft + slide.offsetWidth / 2 - middle)
      if (distance < bestDistance) { bestDistance = distance; best = index }
    })
    setActive(best)
  }, [])

  const goTo = useCallback((index: number) => {
    const track = trackRef.current
    const slide = track?.children[index] as HTMLElement | undefined
    if (!track || !slide) return
    track.scrollTo({ left: slide.offsetLeft + slide.offsetWidth / 2 - track.clientWidth / 2, behavior: reduced.current ? 'auto' : 'smooth' })
  }, [])

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    reduced.current = query.matches
    const update = () => { reduced.current = query.matches }
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  // Start with the middle-ish favourite centred, without scrolling the page.
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const start = Math.min(1, count - 1)
    const slide = track.children[start] as HTMLElement | undefined
    if (slide) track.scrollLeft = slide.offsetLeft + slide.offsetWidth / 2 - track.clientWidth / 2
    measure()
  }, [count, measure])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const onScroll = () => { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(measure) }
    track.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { track.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(frame.current) }
  }, [measure])

  useEffect(() => {
    if (count < 2) return
    const timer = window.setInterval(() => {
      if (paused.current || reduced.current || document.hidden) return
      goTo(((trackRef.current ? activeRef.current : 0) + 1) % count)
    }, AUTOPLAY_MS)
    return () => window.clearInterval(timer)
  }, [count, goTo])

  const activeRef = useRef(0)
  activeRef.current = active

  if (count === 0) return null
  const pause = () => { paused.current = true }
  const resume = () => { paused.current = false }
  const label = variant === 'combo' ? 'Combo Mania combos' : 'Bestselling masalas'

  return (
    <div className={`${styles.root} ${variant === 'combo' ? styles.rootCombo : ''}`} role="group" aria-roledescription="carousel" aria-label={label}
      onMouseEnter={pause} onMouseLeave={resume} onFocus={pause} onBlur={resume} onTouchStart={pause} onTouchEnd={resume}>
      <ul className={styles.track} ref={trackRef} tabIndex={0} aria-label={`${label}, swipe or use the arrow buttons`}
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'ArrowRight') { event.preventDefault(); goTo(Math.min(count - 1, active + 1)) }
          if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(Math.max(0, active - 1)) }
        }}>
        {products.map((product, index) => <Slide key={product.id} product={product} variant={variant} active={index === active} index={index} onFocusSlide={goTo} />)}
      </ul>
      <div className={styles.controls}>
        <button type="button" className={styles.arrow} onClick={() => goTo(Math.max(0, active - 1))} disabled={active === 0} aria-label="Previous"><ArrowLeft size={20} aria-hidden="true" /></button>
        <div className={styles.indicator}>
          <span className={styles.counter} aria-live="polite">{pad(active + 1)} / {pad(count)}</span>
          <div className={styles.dots}>{products.map((product, index) => <button type="button" key={product.id} className={index === active ? styles.dotOn : styles.dot} onClick={() => goTo(index)} aria-label={`Show ${product.name}`} aria-current={index === active} />)}</div>
        </div>
        <button type="button" className={styles.arrow} onClick={() => goTo(Math.min(count - 1, active + 1))} disabled={active === count - 1} aria-label="Next"><ArrowRight size={20} aria-hidden="true" /></button>
      </div>
    </div>
  )
}
