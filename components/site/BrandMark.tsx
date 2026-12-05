import Image from 'next/image'

// The QMS "Taste the tradition" logo. `src` lets the admin replace it (Admin → Storefront → Header).
export default function BrandMark({ className = '', src }: { className?: string; src?: string }) {
  return (
    <span className={`qms-wordmark ${className}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="QMS" />
      ) : (
        <Image src="/images/qms-logo-tradition.png" alt="QMS" width={720} height={335} priority />
      )}
    </span>
  )
}
