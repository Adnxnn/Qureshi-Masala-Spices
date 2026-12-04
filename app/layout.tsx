import type { Metadata } from 'next'
import { Toaster } from 'react-hot-toast'
import './globals.css'
import ClientLayout from './client-layout'
import { getSiteConfigs } from '@/lib/site-config-server'

export const metadata: Metadata = {
  metadataBase: new URL('https://www.qmsfoods.in'),
  title: { default: "QMS — Pure Flavour. Endless Taste.", template: "%s | QMS" },
  description: 'Small-batch masalas crafted in Bangalore. 100% natural, zero preservatives, bold flavours.',
  keywords: ['masala', 'spices', 'biryani masala', 'kebab masala', 'fish fry masala', 'Bangalore'],
  openGraph: {
    title: "QMS",
    description: 'Pure Flavour. Endless Taste.',
    type: 'website',
  },
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { preview, ...siteConfig } = await getSiteConfigs()
  return (
    <html lang="en" className="bg-black">
      <body className="bg-black text-cream antialiased">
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
