import type { MetadataRoute } from 'next'
import { getProducts, getPublicRecipes } from '@/lib/actions'
import { SITE_URL } from '@/lib/brand'

export const revalidate = 3600

const STATIC_PAGES = ['', '/shop', '/recipes', '/our-story', '/our-heritage', '/stock-our-products', '/contact', '/faq', '/terms', '/privacy-policy']

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()
  const [products, recipes] = await Promise.all([
    getProducts().catch(() => []),
    getPublicRecipes().catch(() => []),
  ])
  return [
    ...STATIC_PAGES.map((path) => ({ url: `${SITE_URL}${path}`, lastModified: now, changeFrequency: 'weekly' as const, priority: path === '' ? 1 : 0.7 })),
    ...products
      .filter((product) => product.is_active && product.slug)
      .map((product) => ({ url: `${SITE_URL}/product/${product.slug}`, lastModified: product.updated_at ? new Date(product.updated_at) : now, changeFrequency: 'weekly' as const, priority: 0.9 })),
    ...recipes
      .filter((recipe: any) => recipe.slug)
      .map((recipe: any) => ({ url: `${SITE_URL}/recipes/${recipe.slug}`, lastModified: recipe.updated_at ? new Date(recipe.updated_at) : now, changeFrequency: 'monthly' as const, priority: 0.6 })),
  ]
}
