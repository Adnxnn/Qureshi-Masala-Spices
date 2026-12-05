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
    ]
  },
}
module.exports = nextConfig
