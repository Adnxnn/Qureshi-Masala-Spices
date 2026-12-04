import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getPageBySlug } from '@/lib/pages'
import { getProducts } from '@/lib/actions'
import PageBlocks from '@/components/site/PageBlocks'
import styles from '@/components/site/Storefront.module.css'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const page = await getPageBySlug(params.slug)
  if (!page) return { title: 'Page not found' }
  return {
    title: page.title,
    description: page.description || undefined,
    alternates: { canonical: `/p/${page.slug}` },
    robots: page.isDraft ? { index: false, follow: false } : undefined,
  }
}

export default async function CustomPage({ params }: { params: { slug: string } }) {
  const page = await getPageBySlug(params.slug)
  if (!page) notFound()
  const needsProducts = page.blocks.some((block) => block.type === 'products')
  const products = needsProducts ? await getProducts().catch(() => []) : []

  return (
    <div className={`${styles.storefront} min-h-[60vh] pb-20 pt-12 sm:pt-16`}>
      <div className={styles.container}>
        {page.isDraft && (
          <p className="mb-6 rounded-[10px] border border-[#d9ba79]/40 bg-[#d9ba79]/10 px-4 py-2 text-sm text-[#e2c78d]">
            Draft preview. This version is not live yet.
          </p>
        )}
        {page.blocks.length === 0 ? (
          <h1 className="font-display text-5xl">{page.title}</h1>
        ) : (
          <PageBlocks blocks={page.blocks} products={products} />
        )}
      </div>
    </div>
  )
}
