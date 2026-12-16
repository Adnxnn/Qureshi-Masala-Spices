import type { Metadata } from 'next'
import { Toaster } from 'react-hot-toast'
import './globals.css'
import './admin-theme.css'
import ClientLayout from './client-layout'
import { getSiteConfigs } from '@/lib/site-config-server'
import { BRAND_DESCRIPTION, BRAND_NAME, BRAND_TAGLINE, HOME_TITLE, SITE_URL } from '@/lib/brand'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: BRAND_NAME,
  title: { default: HOME_TITLE, template: '%s | QMS Foods' },
  description: BRAND_DESCRIPTION,
  keywords: ['QMS', 'QMS masala', 'QMS spices', 'QMS foods', 'qmsfoods', 'masala', 'spices', 'biryani masala', 'chicken masala', 'kebab masala', 'fish fry masala', 'Coorg', 'Karnataka'],
  openGraph: {
    siteName: BRAND_NAME,
    title: HOME_TITLE,
    description: BRAND_DESCRIPTION,
    type: 'website',
    locale: 'en_IN',
    images: [{ url: '/images/qms-logo-tradition.png', width: 720, height: 335, alt: BRAND_NAME }],
  },
  twitter: { card: 'summary_large_image', title: HOME_TITLE, description: BRAND_DESCRIPTION, images: ['/images/qms-logo-tradition.png'] },
  // Google Search Console "HTML tag" verification code (Vercel env var).
  verification: process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : undefined,
}

// Tells Google the site name and logo to show in search results.
const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: BRAND_NAME,
      alternateName: ['QMS Foods', 'qmsfoods.in'],
      url: `${SITE_URL}/`,
      publisher: { '@id': `${SITE_URL}/#organization` },
      potentialAction: { '@type': 'SearchAction', target: `${SITE_URL}/shop?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
    },
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: BRAND_NAME,
      alternateName: ['QMS Foods'],
      url: `${SITE_URL}/`,
      logo: { '@type': 'ImageObject', url: `${SITE_URL}/images/qms-icon-512.png`, width: 512, height: 512 },
      image: `${SITE_URL}/images/qms-logo-tradition.png`,
      slogan: BRAND_TAGLINE,
      description: BRAND_DESCRIPTION,
      legalName: "QMS - QURESHI'S MASALA SPICES",
      founder: { '@type': 'Person', name: 'Noor Jahan Aslam' },
      email: 'qmsfoods@gmail.com',
      telephone: '+919591304747',
      address: { '@type': 'PostalAddress', addressRegion: 'Coorg, Karnataka', addressCountry: 'IN' },
      sameAs: ['https://www.instagram.com/qureshis_masala'],
    },
  ],
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { preview, ...siteConfig } = await getSiteConfigs()
  return (
    <html lang="en" className="bg-black">
      <body className="bg-black text-cream antialiased">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }} />
        <ClientLayout siteConfig={siteConfig} preview={preview}>{children}</ClientLayout>
        <Toaster
          position="top-center"
          toastOptions={{
            style: { background: '#17110e', color: '#f4ede0', border: '1px solid rgba(224,200,137,0.22)', borderRadius: '3px' },
            success: { iconTheme: { primary: '#c7a15a', secondary: '#080705' } },
          }}
        />
      </body>
    </html>
  )
}
