import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import ProductGrid from './ProductGrid'
import BannerImage from './BannerImage'
import storefront from './Storefront.module.css'
import { isBestSeller } from '@/lib/product-utils'
import type { PageBlock } from '@/lib/page-blocks'
import type { Product } from '@/types'

const SPACER = { small: 'h-6', medium: 'h-14', large: 'h-24' } as const

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n\s*\n/).map((paragraph, index) => (
        <p key={index} className="mb-4 whitespace-pre-line leading-7 text-[#d6cdbf] last:mb-0">{paragraph}</p>
      ))}
    </>
  )
}

function pickProducts(block: PageBlock, products: Product[]) {
  const limit = Number(block.limit) || 8
  const available = products.filter((product) => product.is_active && product.variants.length > 0)
  if (block.source === 'bestsellers') return available.filter(isBestSeller).slice(0, limit)
  if (block.source === 'picked') {
    const slugs = String(block.slugs ?? '').split(',').map((slug) => slug.trim().replace(/^\/?product\//, '')).filter(Boolean)
    return slugs.map((slug) => available.find((product) => product.slug === slug)).filter((product): product is Product => Boolean(product)).slice(0, limit)
  }
  return available.slice(0, limit)
}

// Renders the blocks of a custom page (Admin → Pages).
export default function PageBlocks({ blocks, products }: { blocks: PageBlock[]; products: Product[] }) {
  return (
    <>
      {blocks.map((block, index) => {
        const centred = block.align === 'center' ? 'text-center mx-auto' : ''
        switch (block.type) {
          case 'heading': {
            const Tag = index === 0 ? 'h1' : 'h2'
            return (
              <div key={index} className={`mb-6 max-w-3xl ${centred}`}>
                {block.eyebrow ? <p className={storefront.eyebrow}>{String(block.eyebrow)}</p> : null}
                <Tag className="font-display text-[clamp(36px,5vw,64px)] font-medium leading-[1.05] tracking-[-0.02em]">
                  {String(block.text)}
                  {block.highlight ? <><br /><em className="text-[#e2c78d]">{String(block.highlight)}</em></> : null}
                </Tag>
              </div>
            )
          }
          case 'text':
            return <div key={index} className={`mb-8 max-w-3xl text-base ${centred}`}><Paragraphs text={String(block.text ?? '')} /></div>
          case 'image': {
            const image = (
              <figure className="mb-8">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={String(block.image)} alt={String(block.alt ?? '')} loading="lazy" className="block h-auto w-full rounded-[18px]" />
                {block.caption ? <figcaption className="mt-2 text-sm text-[#bdb3a4]">{String(block.caption)}</figcaption> : null}
              </figure>
            )
            return block.link ? <Link key={index} href={String(block.link)}>{image}</Link> : <div key={index}>{image}</div>
          }
          case 'banner':
            return (
              <div key={index} className="mb-8">
                <BannerImage desktop={String(block.image_desktop)} mobile={String(block.image_mobile ?? '') || undefined} alt={String(block.alt ?? '')} link={String(block.link ?? '') || undefined} countdownEndsAt={String(block.countdown_ends_at ?? '') || undefined} priority={index === 0} />
              </div>
            )
          case 'button': {
            const primary = block.style !== 'outline'
            return (
              <div key={index} className={`mb-8 ${block.align === 'center' ? 'text-center' : ''}`}>
                <Link href={String(block.link)} className={`inline-flex min-h-12 items-center gap-2 rounded-full px-6 text-sm font-bold ${primary ? 'bg-[#d9ba79] text-[#17130d] hover:bg-[#e8cd92]' : 'border border-[#d9ba79] text-[#e2c78d] hover:bg-[#d9ba79]/10'}`}>
                  {String(block.label)} <ArrowUpRight size={17} aria-hidden="true" />
                </Link>
              </div>
            )
          }
          case 'products': {
            const picked = pickProducts(block, products)
            if (picked.length === 0) return null
            return (
              <section key={index} className="mb-10">
                {block.title ? <h2 className="mb-6 font-display text-4xl font-medium">{String(block.title)}</h2> : null}
                <ProductGrid products={picked} />
              </section>
            )
          }
          case 'spacer':
            return <div key={index} aria-hidden="true" className={SPACER[(block.size as keyof typeof SPACER) ?? 'medium'] ?? SPACER.medium} />
          default:
            return null
        }
      })}
    </>
  )
}
