'use client'
import Script from 'next/script'
import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'

// Visitor counts and page speed for the public shop only (never the admin panel).
// Vercel Analytics / Speed Insights are cookie-free; turn them on once in the Vercel
// dashboard (project -> Analytics). Google Analytics 4 loads only if NEXT_PUBLIC_GA_ID is set.
const GA_ID = process.env.NEXT_PUBLIC_GA_ID?.trim()

export default function SiteAnalytics() {
  return <>
    <Analytics beforeSend={(event) => (event.url.includes('/admin') || event.url.includes('/payment') || event.url.includes('/invoice') ? null : event)} />
    <SpeedInsights />
    {GA_ID && /^G-[A-Z0-9]+$/.test(GA_ID) && <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
      <Script id="ga4-init" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${GA_ID}',{anonymize_ip:true});`}</Script>
    </>}
  </>
}
