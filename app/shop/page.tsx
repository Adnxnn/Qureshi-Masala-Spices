import { getProducts } from '@/lib/actions'
import { getSiteConfig } from '@/lib/site-config-server'
import BannerSlot from '@/components/site/BannerSlot'
import { getActiveCategories } from '@/lib/categories'
import ClientShopPage from './ClientShopPage'
import type { Metadata } from 'next'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Shop Masalas & Spices',
  description: 'Explore QMS spice blends for biryani, kebabs, curries, seafood and everyday cooking. Choose a pack size and order online.',
  alternates: { canonical: '/shop' },
}

export default async function ShopPage() {
  const [allProducts, banners, categories] = await Promise.all([getProducts(), getSiteConfig('banners'), getActiveCategories()])
  return (
    <>
      <BannerSlot banners={banners.items} placement="shop_top" />
      <ClientShopPage initialProducts={allProducts} categories={categories} />
    </>
  )
}
