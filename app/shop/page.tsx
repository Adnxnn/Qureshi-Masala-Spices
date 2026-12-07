import { getProducts } from '@/lib/actions'
import { getSiteConfig } from '@/lib/site-config-server'
import BannerSlot from '@/components/site/BannerSlot'
import { getActiveCategories } from '@/lib/categories'
import ClientShopPage from './ClientShopPage'
import type { Metadata } from 'next'
import { pageMeta } from '@/lib/seo'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = pageMeta({ title: "Shop Masalas Online: Biryani, Chicken, Kebab & Fish", description: "Buy QMS biryani, chicken, chicken kebab, chicken BBQ, fish fry and fish curry masala online. Small-batch blends from Coorg, single packs and combos.", path: '/shop' })

export default async function ShopPage() {
  const [allProducts, banners, categories] = await Promise.all([getProducts(), getSiteConfig('banners'), getActiveCategories()])
  return (
    <>
      <BannerSlot banners={banners.items} placement="shop_top" />
      <ClientShopPage initialProducts={allProducts} categories={categories} />
    </>
  )
}
