import type { Metadata } from 'next'
import Link from 'next/link'
import { getStoreSettings } from '@/lib/store-settings'
import { getSiteConfig } from '@/lib/site-config-server'

export const metadata: Metadata = { title: 'Your Cart & Order', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

const DEFAULT_CLOSED_MESSAGE = 'We are not taking orders right now. Please check back soon.'

export default async function OrderLayout({ children }: { children: React.ReactNode }) {
  const settings = await getStoreSettings()

  if (settings.accepting_orders) return children
  const business = await getSiteConfig('business')

  return (
    <section className="royal-page flex min-h-[70vh] items-center justify-center px-6 py-32">
      <div className="mx-auto max-w-xl text-center">
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.24em] text-gold">Orders paused</p>
        <h1 className="royal-title mb-5 text-5xl sm:text-6xl">We are not taking orders right now</h1>
        <p className="mb-8 whitespace-pre-line text-base leading-7 text-white/70">
          {settings.closed_message?.trim() || DEFAULT_CLOSED_MESSAGE}
        </p>
        <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href="/shop" className="royal-button">Browse our spices</Link>
          <a
            href={`https://wa.me/${business.whatsapp_number}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-white/70 underline-offset-4 hover:text-gold hover:underline"
          >
            Message us on WhatsApp
          </a>
        </div>
      </div>
    </section>
  )
}
