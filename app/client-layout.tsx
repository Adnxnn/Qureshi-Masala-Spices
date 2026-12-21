'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { CartNotificationsProvider } from '@/lib/cart-notifications'
import PremiumCartNotification from '@/components/site/PremiumCartNotification'
import MinimumOrderUnlock from '@/components/site/MinimumOrderUnlock'
import { FavoritesFeedbackProvider } from '@/lib/favorites-feedback'
import { getCurrentUser } from '@/lib/actions'
import type { User as UserType } from '@/types'
import Header from '@/components/site/Header'
import Footer from '@/components/site/Footer'
import PreviewBar from '@/components/site/PreviewBar'
import AnnouncementBar from '@/components/site/AnnouncementBar'
import PromoPopup from '@/components/site/PromoPopup'
import SiteAnalytics from '@/components/site/SiteAnalytics'
import CampaignPopup from '@/components/site/CampaignPopup'
import { SiteConfigProvider } from '@/lib/site-config-client'
import type { ConfigValues } from '@/lib/config-registry'

export default function ClientLayout({
  children,
  siteConfig,
  preview,
}: {
  children: React.ReactNode
  siteConfig: ConfigValues
  preview: boolean
}) {
  const pathname = usePathname()
  const [user, setUser] = useState<UserType | null>(null)

  const isAdmin = pathname.startsWith('/admin')

  useEffect(() => {
    if (!isAdmin) {
      loadUser()
    }
  }, [pathname, isAdmin])

  const loadUser = async () => {
    const userData = await getCurrentUser()
    setUser(userData)
  }

  if (isAdmin) {
    return <SiteConfigProvider value={siteConfig}>{children}</SiteConfigProvider>
  }

  return (
    <SiteConfigProvider value={siteConfig}>
    <CartNotificationsProvider>
      <FavoritesFeedbackProvider>
      {preview && <PreviewBar />}
      <AnnouncementBar />
      <Header user={user} />

      <main id="main-content" tabIndex={-1} className="customer-site min-h-screen w-full">
        {children}
      </main>

      <PremiumCartNotification />
      <MinimumOrderUnlock />
      <PromoPopup />
      <CampaignPopup />
      <Footer />
      <SiteAnalytics />
      </FavoritesFeedbackProvider>
    </CartNotificationsProvider>
    </SiteConfigProvider>
  )
}
