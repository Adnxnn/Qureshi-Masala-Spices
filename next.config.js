/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: 'core-normal.traeapi.us' },
    ],
  },
  // The old domain and the bare domain permanently point to www.qmsfoods.in,
  // so search engines move old results to the new address.
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: '(?:www\\.)?qureshismasalaspices\\.com' }],
        destination: 'https://www.qmsfoods.in/:path*',
        permanent: true,
      },
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'qmsfoods\\.in' }],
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
