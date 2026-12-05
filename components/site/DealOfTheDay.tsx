'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import type { ActiveDeal, Product } from '@/types'
import storefront from './Storefront.module.css'
import styles from './HomeExtras.module.css'

function formatWeight(grams: number) {
  return grams === 1 ? 'combo of 4' : grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`
}

function remaining(endsAt: string) {
  const ms = Math.max(0, new Date(endsAt).getTime() - Date.now())
  return {
    done: ms === 0,
    hours: Math.floor(ms / 3_600_000),
    minutes: Math.floor((ms % 3_600_000) / 60_000),
    seconds: Math.floor((ms % 60_000) / 1000),
  }
}

export default function DealOfTheDay({ product, deal }: { product: Product; deal: ActiveDeal }) {
  // Render the timer only after mount so server and browser HTML match.
  const [time, setTime] = useState<ReturnType<typeof remaining> | null>(null)

  useEffect(() => {
    const tick = () => setTime(remaining(deal.endsAt))
    tick()
    const interval = window.setInterval(tick, 1000)
    return () => window.clearInterval(interval)
  }, [deal.endsAt])

  if (time?.done) return null

  const variant = product.variants[0]
  const was = Math.max(Number(variant?.original_price) || 0, variant?.price ?? 0)
  const pad = (value: number) => String(value).padStart(2, '0')

  return (
    <section className={styles.deal} aria-labelledby="deal-title">
      <div className={`${storefront.container} ${styles.dealInner}`}>
        <div className={styles.dealImage}>
          <span className={styles.dealBadge}>{deal.discountPercent}% off</span>
          {product.image_url && <Image src={product.image_url} alt={product.name} fill sizes="(max-width: 860px) 300px, 420px" />}
        </div>
        <div className={styles.dealCopy}>
          <p className={storefront.eyebrow}>Deal of the day</p>
          <h2 id="deal-title">
            {product.name}, <em>{deal.discountPercent}% off.</em>
          </h2>
          <p>{deal.title || product.short_description || 'Today’s pick from the QMS kitchen, at a price that won’t last.'}</p>

          <div className={styles.timer} role="timer" aria-live="off" aria-label="Time left for this deal">
            <div><strong>{time ? pad(time.hours) : '--'}</strong><span>Hrs</span></div>
            <div><strong>{time ? pad(time.minutes) : '--'}</strong><span>Min</span></div>
            <div><strong>{time ? pad(time.seconds) : '--'}</strong><span>Sec</span></div>
          </div>

          {variant && (
            <div className={styles.priceRow}>
              <span className={styles.price}>₹{variant.price}</span>
              {was > variant.price && <span className={styles.was}>₹{was}</span>}
              {was > variant.price && <span className={styles.save}>Save ₹{was - variant.price}</span>}
              <span className={styles.was} style={{ textDecoration: 'none' }}>{formatWeight(variant.weight_grams)} pack</span>
            </div>
          )}

          <Link href={`/product/${product.slug}`} className={styles.dealButton}>
            Shop the deal <ArrowUpRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  )
}
