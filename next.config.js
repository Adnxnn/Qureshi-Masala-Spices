/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // WebP only (AVIF has an open advisory on this Next version), and no giant 4K versions:
    // the biggest layout is ~1200px wide.
    formats: ['image/webp'],
    deviceSizes: [360, 480, 640, 828, 1080, 1280, 1600],
    imageSizes: [64, 96, 128, 192, 256, 384],
    minimumCacheTTL: 604800,
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: 'core-normal.traeapi.us' },
    ],
  },
  // The old domain and the bare domain permanently point to www.qmsfoods.in,
  // so search engines move old results to the new address.
  // Basic browser protections on every page. (A full Content-Security-Policy is left out
  // on purpose: Cashfree, Supabase and inline JSON-LD need a carefully tested policy.)
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self)' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
        ],
      },
      // Product photos and fonts never change under the same name: let browsers keep them.
      { source: '/images/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }] },
    ]
  },
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: '(?:www\\.)?qureshismasalaspices\\.com' }],
        destination: 'https://www.qmsfoods.in/:path*',
        permanent: true,
      },
      // An old copy of the homepage; send it to the real one.
      { source: '/site', destination: '/', permanent: true },
      { source: '/site/:path*', destination: '/', permanent: true },
      // The first combo was renamed; old shared links keep working.
      { source: '/product/the-chicken-feast-combo', destination: '/product/murgh-mania-combo', permanent: true },
    ]
  },
}
module.exports = nextConfig
