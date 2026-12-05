import Link from 'next/link'
import Image from 'next/image'
import type { Metadata } from 'next'
import { ArrowRight, ChefHat, Gift, Wallet, MessageCircle, Package, Drumstick, Sparkles } from 'lucide-react'
import { getProducts } from '@/lib/actions'
import { getActiveCategories } from '@/lib/categories'
import { getSiteConfig } from '@/lib/site-config-server'
import { COMBO_CATEGORY_SLUG, comboHasFish, isCombo } from '@/lib/combos'
import { SITE_URL } from '@/lib/brand'
import ProductGrid from '@/components/site/ProductGrid'
import storefront from '@/components/site/Storefront.module.css'
import styles from './ComboMania.module.css'
import type { Product } from '@/types'

export const dynamic = 'force-dynamic'

const HERO_IMAGE = '/images/combos/combo-mania-hero.png'

export const metadata: Metadata = {
  title: 'Combo Mania: Chicken & Fish Masala Combos',
  description: 'Explore exciting chicken and fish masala combo packs from QMS. Discover your favourite flavours together at special prices.',
  alternates: { canonical: '/combo-mania' },
  openGraph: {
    title: 'Combo Mania: Chicken & Fish Masala Combos',
    description: 'Explore exciting chicken and fish masala combo packs from QMS. Discover your favourite flavours together at special prices.',
    url: '/combo-mania',
    images: [{ url: HERO_IMAGE, width: 1600, height: 900, alt: 'QMS Combo Mania masala packs' }],
  },
}

const absoluteUrl = (value: string) => (value.startsWith('http') ? value : `${SITE_URL}${value.startsWith('/') ? '' : '/'}${value}`)
const productSlug = (product: Product) =>
  product.slug || product.name.toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')


const reasons = [
  { Icon: Gift, title: 'Made for gifting', text: 'A ready box of masalas that suits festivals, weddings and housewarmings.', tone: 'blush' },
  { Icon: Wallet, title: 'One simple price', text: 'Four full-flavour masalas for one launch price.', tone: 'leaf' },
  { Icon: ChefHat, title: 'A full feast', text: 'Each combo covers the masalas for a whole menu, from starters to biryani.', tone: 'sun' },
] as const

const points = [
  { Icon: Package, text: '4 products in every combo' },
  { Icon: Drumstick, text: 'Chicken & fish favourites' },
  { Icon: Sparkles, text: 'Freshly packed' },
] as const

const filters = [
  { key: 'all', label: 'All', href: '/combo-mania#combos' },
  { key: 'chicken', label: 'Chicken', href: '/combo-mania?type=chicken#combos' },
  { key: 'mixed', label: 'Fish & chicken', href: '/combo-mania?type=mixed#combos' },
] as const

export default async function ComboManiaPage({ searchParams }: { searchParams?: { type?: string | string[] } }) {
  const rawType = Array.isArray(searchParams?.type) ? searchParams?.type[0] : searchParams?.type
  const type = rawType === 'chicken' || rawType === 'mixed' ? rawType : 'all'

  let products: Product[] = []
  let comboCategoryIds: string[] = []
  try {
    const [allProducts, categories] = await Promise.all([getProducts(), getActiveCategories()])
    comboCategoryIds = categories.filter((category) => category.slug === COMBO_CATEGORY_SLUG).map((category) => category.id)
    products = allProducts.filter((product) => isCombo(product, comboCategoryIds)).sort((a, b) => Number(!!b.is_bestseller) - Number(!!a.is_bestseller))
  } catch (error) {
    console.error('[combo-mania] could not load combos:', error)
  }

  const prices = products.map((product) => product.variants?.[0]?.price ?? 0).filter((price) => price > 0)
  const lowest = prices.length > 0 ? Math.min(...prices) : 0
  const shown = type === 'chicken' ? products.filter((p) => !comboHasFish(p)) : type === 'mixed' ? products.filter(comboHasFish) : products

  let whatsapp = ''
  try {
    whatsapp = ((await getSiteConfig('business')).whatsapp_number ?? '').replace(/\D/g, '')
  } catch (error) {
    console.error('[combo-mania] could not load business settings:', error)
  }
  const whatsappLink = (message: string) => (whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}` : '/contact')

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Combo Mania',
    itemListElement: products.map((product, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'Product',
        name: product.name,
        url: `${SITE_URL}/product/${productSlug(product)}`,
        ...(product.image_url ? { image: absoluteUrl(product.image_url) } : {}),
      },
    })),
  }

  return (
    <main className={storefront.storefront}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      <section className={styles.hero}>
        <div className={`${storefront.container} ${styles.heroInner}`}>
          <div className={styles.heroCopy}>
            <h1 className={styles.title}>COMBO MANIA</h1>
            <p className={styles.subtitle}>More Flavours. More Choices. More Value.</p>
            <p className={styles.lead}>Your favourite chicken and fish masalas, now together in exciting value combos!</p>
            <div className={styles.actions}>
              <a href="#combos" className={storefront.primaryButton}>Shop Combos <ArrowRight size={18} aria-hidden="true" /></a>
              {lowest > 0 && <span className={styles.sticker}>Starting at ₹{lowest}</span>}
            </div>
          </div>
          <div className={styles.heroVisual}>
            <Image src={HERO_IMAGE} alt="Six QMS chicken and fish masala packs arranged as Combo Mania" width={1600} height={900} priority sizes="(min-width: 900px) 600px, 92vw" className={styles.heroImage} />
          </div>
        </div>
      </section>

      <section className={styles.strip} aria-label="Combo highlights">
        <ul className={`${storefront.container} ${styles.stripList}`}>
          {points.map(({ Icon, text }) => (
            <li key={text}><Icon size={20} aria-hidden="true" /> {text}</li>
          ))}
        </ul>
      </section>

      <section id="combos" className={storefront.section}>
        <div className={storefront.container}>
          <div className={storefront.sectionHeading}>
            <div>
              <p className={storefront.eyebrow}>All combos</p>
              <h2>Pick your combo</h2>
            </div>
          </div>
          {products.length > 0 && (
            <nav className={styles.filters} aria-label="Filter combos">
              {filters.map((filter) => (
                <Link key={filter.key} href={filter.href} scroll={false} className={`${styles.filter} ${type === filter.key ? styles.filterActive : ''}`} aria-current={type === filter.key ? 'page' : undefined}>
                  {filter.label}
                </Link>
              ))}
            </nav>
          )}
          {shown.length > 0 ? (
            <ProductGrid products={shown} comboCategoryIds={comboCategoryIds} />
          ) : products.length > 0 ? (
            <div className={styles.empty}>
              <h3>No combos in this group yet</h3>
              <p>Try another filter to see every combo we have.</p>
              <Link href="/combo-mania#combos" className={storefront.primaryButton}>Show all combos <ArrowRight size={18} aria-hidden="true" /></Link>
            </div>
          ) : (
            <div className={styles.empty}>
              <h3>New combos are on the way</h3>
              <p>We are packing fresh masala sets right now. Meanwhile, you can browse every single pack in our shop.</p>
              <Link href="/shop" className={storefront.primaryButton}>Browse the shop <ArrowRight size={18} aria-hidden="true" /></Link>
            </div>
          )}
        </div>
      </section>

      <section className={styles.why} aria-labelledby="why-combos">
        <div className={storefront.container}>
          <h2 id="why-combos" className={styles.whyTitle}>Why choose a combo?</h2>
          <ul className={styles.cards}>
            {reasons.map(({ Icon, title, text, tone }) => (
              <li key={title} className={`${styles.card} ${styles[tone]}`}>
                <span className={styles.icon}><Icon size={24} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={styles.cta}>
        <div className={`${storefront.container} ${styles.ctaInner}`}>
          <div>
            <h2>Want a custom combo for a party or gift?</h2>
            <p>Tell us what you are cooking and how many people you are feeding. We will put a box together for you.</p>
          </div>
          <a
            href={whatsappLink('Hi QMS, I would like a custom masala combo for a party or gift.')}
            className={styles.ctaButton}
            target={whatsapp ? '_blank' : undefined}
            rel={whatsapp ? 'noopener noreferrer' : undefined}
          >
            <MessageCircle size={18} aria-hidden="true" /> Chat on WhatsApp
          </a>
        </div>
      </section>
    </main>
  )
}
