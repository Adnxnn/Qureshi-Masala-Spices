import { isWithinSchedule, type BannerItem } from '@/lib/config-registry'
import BannerImage from './BannerImage'

// All active, in-schedule banners for one placement, stacked.
export default function BannerSlot({ banners, placement }: { banners: BannerItem[]; placement: BannerItem['placement'] }) {
  const now = Date.now()
  const active = banners.filter((banner) => banner.enabled && banner.placement === placement && banner.image_desktop && isWithinSchedule(banner, now))
  if (active.length === 0) return null

  return (
    <section aria-label="Promotions" className="mx-auto my-8 grid w-[min(1280px,calc(100%-32px))] gap-4 sm:my-12 sm:w-[min(1280px,calc(100%-80px))]">
      {active.map((banner, index) => (
        <BannerImage
          key={`${banner.image_desktop}-${index}`}
          desktop={banner.image_desktop}
          mobile={banner.image_mobile}
          alt={banner.alt}
          link={banner.link}
          countdownEndsAt={banner.countdown_ends_at}
          priority={placement === 'home_top' && index === 0}
        />
      ))}
    </section>
  )
}
