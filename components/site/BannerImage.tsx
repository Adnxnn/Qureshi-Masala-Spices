import Link from 'next/link'
import Countdown from './Countdown'

// Responsive banner: the mobile image is used below 768px if set.
export default function BannerImage({
  desktop,
  mobile,
  alt,
  link,
  countdownEndsAt,
  priority = false,
}: {
  desktop: string
  mobile?: string
  alt: string
  link?: string
  countdownEndsAt?: string
  priority?: boolean
}) {
  const image = (
    <span className="relative block overflow-hidden rounded-[18px]">
      <picture>
        {mobile ? <source media="(max-width: 767px)" srcSet={mobile} /> : null}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={desktop} alt={alt} loading={priority ? 'eager' : 'lazy'} className="block h-auto w-full" />
      </picture>
      {countdownEndsAt ? (
        <span className="absolute bottom-3 left-3 rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold text-white sm:bottom-5 sm:left-5 sm:text-sm">
          <Countdown endsAt={countdownEndsAt} />
        </span>
      ) : null}
    </span>
  )
  return link ? <Link href={link} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9ba79]">{image}</Link> : image
}
