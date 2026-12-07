import Image from 'next/image'
import type { Metadata } from 'next'
import { pageMeta } from '@/lib/seo'
import { BRAND_DESCRIPTION, HOME_TITLE } from '@/lib/brand'
import Link from 'next/link'
import { Fragment } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, Clock3, Leaf, Package } from 'lucide-react'
import { getProducts, getPublicRecipes } from '@/lib/actions'
import HeroProductCarousel from '@/components/site/HeroProductCarousel'
import SpotlightCarousel from '@/components/site/SpotlightCarousel'
import SpiceFinder from '@/components/site/SpiceFinder'
import HomeStoryFilm from '@/components/site/HomeStoryFilm'
import SpiceToSupper, { type SupperPair } from '@/components/site/SpiceToSupper'
import styles from '@/components/site/Storefront.module.css'
import homeCombo from '@/components/site/HomeCombo.module.css'
import DealOfTheDay from '@/components/site/DealOfTheDay'
import HomeProcess from '@/components/site/HomeProcess'
import HomeReviews from '@/components/site/HomeReviews'
import { getActiveDeal, getStoreSettings } from '@/lib/store-settings'
import { getSiteConfigs } from '@/lib/site-config-server'
import BannerSlot from '@/components/site/BannerSlot'
import type { HomepageSectionId } from '@/lib/config-registry'
import { getPublishedReviews } from '@/lib/reviews'
import { isBestSeller } from '@/lib/product-utils'
import { isSoldOut } from '@/lib/stock'
import { isCombo } from '@/lib/combos'

export const dynamic = 'force-dynamic'
// The homepage is the main search result for QMS: its own title, description and canonical link.
export const metadata: Metadata = { ...pageMeta({ title: HOME_TITLE, description: BRAND_DESCRIPTION, path: '/' }), title: { absolute: HOME_TITLE } }

const Sparkle = () => <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 0c.6 6.4 5.6 11.4 12 12-6.4.6-11.4 5.6-12 12-.6-6.4-5.6-11.4-12-12C6.4 11.4 11.4 6.4 12 0Z" /></svg>

const categories = [
  { name: 'Chicken favourites', category: 'chicken', note: 'For grills, curries & gatherings', image: '/images/Chicken Masala.png' },
  { name: 'Coastal flavours', category: 'seafood', note: 'Make the catch of the day count', image: '/images/Fish Curry Masala.png' },
  { name: 'Vegetarian kitchen', category: 'vegetarian', note: 'Everyday dishes, full of character', image: '/images/Sambar Masala.png' },
  { name: 'The spice cupboard', category: 'pantry', note: 'The beginning of something delicious', image: '/images/Garam Masala.png' },
]

export default async function HomePage() {
  const [products, recipes, settings, reviews] = await Promise.all([getProducts(), getPublicRecipes().catch(() => []), getStoreSettings(), getPublishedReviews()])
  const { features, homepage_layout: layout, banners } = await getSiteConfigs()
  const available = products.filter(product => !isSoldOut(product))
  const combos = available.filter(product => isCombo(product))
  const bestsellers = available.filter(product => isBestSeller(product) && !isCombo(product))
  const selection = (bestsellers.length > 0 ? bestsellers : available.filter(product => !isCombo(product))).slice(0, 4)
  const deal = getActiveDeal(settings)
  const dealProduct = deal ? available.find(product => product.id === deal.productId) : undefined
  const prepaid = settings.online_payments_enabled
  const recipeSelection = [...recipes].sort((a, b) => Number(b.is_featured) - Number(a.is_featured)).slice(0, 3)
  const sortedRecipes = [...recipes].sort((a, b) => Number(b.is_featured) - Number(a.is_featured))
  const supperPairs: SupperPair[] = products.filter(product => product.is_active && product.image_url).flatMap(product => {
    const recipe = sortedRecipes.find(item => item.thumbnail_url && item.recipe_products?.some(link => link.product_id === product.id || link.products?.slug === product.slug))
    if (!recipe?.thumbnail_url) return []
    return [{ productName: product.name, productSlug: product.slug, productImage: product.image_url, packSize: product.variants?.[0]?.weight_grams ?? null, recipeId: recipe.id, recipeName: recipe.name, recipeSlug: recipe.slug, recipeImage: recipe.thumbnail_url, recipeTime: recipe.total_time }]
  })

  // Each homepage section, keyed by the id used in Admin → Storefront →
  // Homepage sections, which controls order, visibility and devices.
  const sections: Record<HomepageSectionId, React.ReactNode> = {
    hero: <>
    <section className={styles.hero} aria-labelledby="home-title">
      <div className={styles.heroCopy}>
        <p className={styles.eyebrow}><span className={styles.smallRule} /> QMS</p>
        <h1 id="home-title">Good food.<br />Great company.<br /><em>Unforgettable flavour.</em></h1>
        <p className={styles.heroDescription}>Small-batch QMS masalas, made in Coorg.<br />For the recipes you grew up with, and the ones you&apos;ll make your own.</p>
        <div className={styles.heroActions}><Link href="/shop" className={styles.primaryButton}>Explore the spices <ArrowUpRight size={19} /></Link><Link href="/our-story" className={styles.textLink}>Our story <ArrowUpRight size={17} /></Link></div>
        <a href="#collection" className={styles.discover}><ArrowDown size={16} /> Discover your next favourite</a>
      </div>
      <HeroProductCarousel products={products.filter(product => product.is_active && product.image_url && !isCombo(product)).map(product => ({
        id: product.id,
        name: product.name,
        image: product.image_url,
        href: `/product/${product.slug || product.name.toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`,
      }))} />
    </section>
    </>,
    service_bar: <>
    <div className={styles.marquee}>
      <p className={styles.srOnly}>Small-batch blends, no added preservatives, freshly ground, packed in resealable pouches, {prepaid ? 'secure online payment' : 'orders confirmed personally on WhatsApp'}.</p>
      <div className={styles.marqueeTrack} aria-hidden="true">
        {[0, 1].map(copy => <Fragment key={copy}>
          {['Small-batch blends', 'No added preservatives', 'Freshly ground', 'Resealable packs', prepaid ? 'Secure online payment' : 'Confirmed on WhatsApp', 'Made in Coorg'].map(item => <span key={item}><Sparkle /> {item}</span>)}
        </Fragment>)}
      </div>
    </div>
    </>,
    banners_top: <BannerSlot banners={banners.items} placement="home_top" />,
    deal: deal && dealProduct ? <DealOfTheDay product={dealProduct} deal={deal} /> : null,
    spice_finder: <SpiceFinder />,
    collection: <>
    <section id="collection" className={styles.section}>
      <div className={styles.container}>
        <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>The collection</p><h2>A flavour for<br /><em>every kind of cook.</em></h2></div><p>Weeknight comfort. Weekend feasts. Find the spices that belong in your kitchen.</p></div>
        <div className={styles.categoryGrid}>{categories.map((category, index) => <Link key={category.category} href={`/shop?category=${category.category}`} className={`${styles.categoryCard} ${styles[`tone${index % 4}`]}`}><span className={styles.categoryNumber}>0{index + 1}</span><div className={styles.categoryImage}><Image src={category.image} alt="" fill sizes="(max-width: 767px) 40vw, 20vw" /></div><div><h3>{category.name}</h3><p>{category.note}</p></div><ArrowUpRight className={styles.categoryArrow} size={20} aria-hidden="true" /></Link>)}</div>
      </div>
    </section>
    </>,
    bestsellers: <>
    {combos.length > 0 && (() => {
      const prices = combos.map(c => c.variants?.[0]?.price ?? 0).filter(v => v > 0)
      const lowest = prices.length > 0 ? Math.min(...prices) : 0
      return <section className={homeCombo.section} aria-labelledby="combo-title">
      <div className={styles.container}>
        <div className={homeCombo.banner}>
          <div className={homeCombo.copy}>
            <p className={homeCombo.eyebrow}>NEW</p>
            <h2 id="combo-title" className={homeCombo.title}>COMBO MANIA IS HERE!</h2>
            <p className={homeCombo.sub}>Your Favourite Masalas. Together at Special Prices.</p>
            <p className={homeCombo.text}>Explore our exciting chicken and fish masala combinations. Four favourites in one convenient combo!</p>
            <div className={homeCombo.actions}>
              <Link href="/combo-mania" className={homeCombo.cta}>EXPLORE COMBOS <ArrowRight size={18} aria-hidden="true" /></Link>
              {lowest > 0 && <span className={homeCombo.sticker}>Starting at ₹{lowest}</span>}
            </div>
          </div>
          <Link href="/combo-mania" className={homeCombo.visual} aria-label="Explore all Combo Mania packs">
            <Image src="/images/combos/combo-mania-hero.png" alt="QMS chicken and fish masala combo packs" width={1600} height={900} sizes="(min-width: 900px) 560px, 92vw" className={homeCombo.image} />
          </Link>
        </div>
        <div className={homeCombo.row}>
          <SpotlightCarousel products={[...combos].sort((a, b) => Number(!!b.is_bestseller) - Number(!!a.is_bestseller))} variant="combo" />
        </div>
        {combos.length > 1 && <p className={homeCombo.more}><Link href="/combo-mania" className={styles.textLink}>See all {combos.length} combos <ArrowUpRight size={18} aria-hidden="true" /></Link></p>}
      </div>
    </section>
    })()}
    {selection.length > 0 ? <section className={styles.selectionSection}>
      <div className={styles.container}>
        <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>{bestsellers.length > 0 ? 'Bestsellers' : 'Meet your next kitchen staple'}</p><h2>{bestsellers.length > 0 ? <>Tried once,<br /><em>reordered forever.</em></> : <>Ready for <em>your table.</em></>}</h2></div><Link href="/shop" className={styles.textLink}>Shop the full collection <ArrowUpRight size={18} /></Link></div>
        <SpotlightCarousel products={(bestsellers.length > 0 ? bestsellers : available.filter(product => !isCombo(product))).slice(0, 8)} variant="single" />
      </div>
    </section> : null}
    </>,
    banners_middle: <BannerSlot banners={banners.items} placement="home_middle" />,
    spice_to_supper: <SpiceToSupper pairs={supperPairs} />,
    process: <HomeProcess steps={settings.process_steps} />,
    story: <>
    <section className={styles.storySection}>
      <div className={styles.storyVisual}><HomeStoryFilm /><span>Food connects us.</span><Link href="/our-story" className={styles.storyFilmLink}>Watch our story <ArrowUpRight size={16} /></Link></div>
      <div className={styles.storyCopy}><p className={styles.eyebrow}>More than a meal</p><h2>Some stories<br />are told<br /><em>through flavour.</em></h2><p>A familiar aroma. A recipe passed around the family. One more serving shared across the table. These are the moments that inspire QMS.</p><p>We believe the right blend is the beginning of a meal worth remembering.</p><Link href="/our-story" className={styles.outlineButton}>Meet QMS <ArrowUpRight size={18} /></Link></div>
    </section>
    </>,
    reviews: <HomeReviews reviews={reviews} />,
    recipes: features.show_recipes && recipeSelection.length > 0 ? <section className={styles.recipeSection} aria-labelledby="home-recipes-title"><div className={styles.container}>
      <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>From spice to supper</p><h2 id="home-recipes-title">The next thing<br /><em>worth making.</em></h2></div><Link href="/recipes" className={styles.textLink}>See every recipe <ArrowUpRight size={18} /></Link></div>
      <div className={styles.recipeGrid}>{recipeSelection.map((recipe, index) => { const image = recipe.thumbnail_url || recipe.recipe_products?.[0]?.products?.image_url; return <Link href={`/recipes/${recipe.slug}`} key={recipe.id} className={styles.recipeCard}><div className={styles.recipeImage}>{image ? <Image src={image} alt="" fill sizes="(max-width: 767px) 82vw, 32vw" /> : <Leaf size={55} aria-hidden="true" />}<span>0{index + 1} / COOK WITH CHARACTER</span></div><div className={styles.recipeInfo}><p>{recipe.cuisine_or_category || (recipe.is_vegetarian ? 'Vegetarian' : 'From our kitchen')}{recipe.total_time ? <> <span aria-hidden="true">·</span> <Clock3 size={13} /> {recipe.total_time} min</> : null}</p><h3>{recipe.name}</h3><span>Explore recipe <ArrowUpRight size={18} /></span></div></Link> })}</div>
    </div></section> : null,
    banners_bottom: <BannerSlot banners={banners.items} placement="home_bottom" />,
    closing: <>
    <section className={`${styles.section} ${styles.closingSection}`}>
      <div className={styles.container}>
        <div className={styles.closingIntro}><p className={styles.eyebrow}>Beyond the spice jar</p><h2>There&apos;s more to <em>the story.</em></h2><p>From the recipes we share to the shelves we join, discover the world behind the flavour.</p></div>
        <div className={styles.editorialGrid}>
          <Link href="/our-heritage" className={styles.editorialCard}><span className={styles.editorialTop}><Leaf size={23} aria-hidden="true" /><span>01 / Our heritage</span></span><h2>Recipes worth<br /><em>passing on.</em></h2><p>Meet the traditions and moments that inspire every blend.</p><span className={styles.textLink}>Explore our heritage <ArrowUpRight size={18} /></span></Link>
          <Link href="/stock-our-products" className={styles.editorialCard}><span className={styles.editorialTop}><Package size={23} aria-hidden="true" /><span>02 / For retailers</span></span><h2>Good flavour<br /><em>belongs everywhere.</em></h2><p>Bring QMS to your shelves.</p><span className={styles.textLink}>Stock our products <ArrowUpRight size={18} /></span></Link>
        </div>
        <div className={styles.howToOrder}><div><p className={styles.eyebrow}>Simple, personal ordering</p><h2>Your kitchen.<br /><em>Our next destination.</em></h2><Link href="/shop" className={styles.orderCta}>Find your flavour <ArrowRight size={18} /></Link></div><ol><li><span>01</span><div><h3>Find your flavour</h3><p>Choose your spices, pack sizes and quantities.</p></div></li><li><span>02</span><div><h3>Share your details</h3><p>Review your cart and enter your delivery address.</p></div></li><li><span>03</span><div>{prepaid ? <><h3>Pay securely</h3><p>Pay online with UPI, card or netbanking. We confirm and pack your order straight away.</p></> : <><h3>Connect on WhatsApp</h3><p>Submit your order and confirm delivery and payment with our team. No payment is collected on this website.</p></>}</div></li></ol></div>
      </div>
    </section>
    </>,
  }

  return <div className={`${styles.storefront} ${styles.home}`}>
    {layout.sections.filter((section) => section.visible).map((section) => {
      const content = sections[section.id]
      if (!content) return null
      if (section.devices === 'desktop') return <div key={section.id} className="hidden md:contents">{content}</div>
      if (section.devices === 'mobile') return <div key={section.id} className="contents md:hidden">{content}</div>
      return <Fragment key={section.id}>{content}</Fragment>
    })}
  </div>
}