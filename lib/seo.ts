import type { Metadata } from 'next'
import { BRAND_NAME } from '@/lib/brand'

const SHARE_IMAGE = { url: '/images/qms-logo-tradition.png', width: 720, height: 335, alt: BRAND_NAME }

// Title, description, canonical link and link-preview tags for one public page,
// so search results and shared links show that page, not the homepage.
export function pageMeta({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { siteName: BRAND_NAME, type: 'website', locale: 'en_IN', title, description, url: path, images: [SHARE_IMAGE] },
    twitter: { card: 'summary_large_image', title, description, images: [SHARE_IMAGE.url] },
  }
}
