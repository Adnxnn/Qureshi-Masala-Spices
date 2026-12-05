import Link from 'next/link'
import type { Metadata } from 'next'
import { ArrowRight, ChefHat, Gift, Wallet, MessageCircle, Sparkles } from 'lucide-react'
import { getProducts } from '@/lib/actions'
import { getActiveCategories } from '@/lib/categories'
import { getSiteConfig } from '@/lib/site-config-server'
import { COMBO_CATEGORY_SLUG, isCombo } from '@/lib/combos'
import { BRAND_NAME, SITE_URL } from '@/lib/brand'
import ProductGrid from '@/components/site/ProductGrid'
import storefront from '@/components/site/Storefront.module.css'
import styles from './ComboMania.module.css'
import type { Product } from '@/types'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Combo Mania: masala combo boxes',
  description: `Hand-picked ${BRAND_NAME} masala combo boxes at a combo price. Great for gifting, party cooking and stocking up. Order online.`,
  alternates: { canonical: '/combo-mania' },
}

const absoluteUrl = (value: string) => (value.startsWith('http') ? value : `${SITE_URL}${value.startsWith('/') ? '' : '/'}${value}`)
const productSlug = (product: Product) =>
  product.slug || product.name.toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

const reasons = [
  { Icon: Gift, title: 'Made for gifting', text: 'A ready box of masalas that suits festivals, weddings and housewarmings.', tone: 'blush' },
  { Icon: Wallet, title: 'Better value', text: 'Buying the set costs less than picking each pack on its own.', tone: 'leaf' },
  { Icon: ChefHat, title: 'A full feast', text: 'Each combo covers the masalas for a whole menu, from starters to biryani.', tone: 'sun' },
] as const

export default async function ComboManiaPage() {
  let products: Product[] = []
  let comboCategoryIds: string[] = []
  try {
    const [allProducts, categories] = await Promise.all([getProducts(), getActiveCategories()])
    comboCategoryIds = categories.filter((category) => category.slug === COMBO_CATEGORY_SLUG).map((category) => category.id)
    products = allProducts.filter((product) => isCombo(product, comboCategoryIds))
  } catch (error) {
    console.error('[combo-mania] could not load combos:', error)
  }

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
          <p className={storefront.eyebrow}><Sparkles size={14} aria-hidden="true" /> Combo Mania</p>
          <h1 className={styles.title}>
            More masalas.
            <em className={styles.titleAccent}>One happy box.</em>
          </h1>
          <p className={styles.lead}>Hand-picked QMS masala sets that cook a full feast, at a combo price.</p>
          <div className={styles.actions}>
            <a href="#combos" className={storefront.primaryButton}>Shop combos <ArrowRight size={18} aria-hidden="true" /></a>
            <a
              href={whatsappLink('Hi QMS, I would like help choosing a masala combo.')}
              className={styles.outlineLight}
              target={whatsapp ? '_blank' : undefined}
              rel={whatsapp ? 'noopener noreferrer' : undefined}
            >
              <MessageCircle size={18} aria-hidden="true" /> Ask us on WhatsApp
            </a>
          </div>
          <ul className={styles.chips}>
            <li>Better value than single packs</li>
            <li>Perfect for gifting</li>
            <li>Freshly packed</li>
          </ul>
        </div>
      </section>

      <section id="combos" className={storefront.section}>
        <div className={storefront.container}>
          <div className={storefront.sectionHeading}>
            <div>
              <p className={storefront.eyebrow}>All combos</p>
              <h2>Pick your feast.</h2>
            </div>
          </div>
          {products.length > 0 ? (
            <ProductGrid products={products} comboCategoryIds={comboCategoryIds} />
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
