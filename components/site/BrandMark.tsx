import Image from 'next/image'

// The QMS logo. `src` lets the admin replace it (Admin → Storefront → Header).
export default function BrandMark({ className = '', src }: { className?: string; src?: string }) {
  return (
    <span className={`qms-wordmark ${className}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="QMS" />
      ) : (
        <Image src="/images/qms-logo-transparent.png" alt="QMS" width={1802} height={873} priority />
      )}
    </span>
  )
}
