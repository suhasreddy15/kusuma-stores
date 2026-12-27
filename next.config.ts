import type { NextConfig } from 'next'
import { supabaseUrl as url } from './lib/supabase-url'
import { validatePublicConfig } from './lib/public-config'
validatePublicConfig(process.env)
const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  serverExternalPackages: ['@electric-sql/pglite', 'postgres', 'sharp'],
  outputFileTracingIncludes: { '/*': ['./supabase/prod-ca-2021.crt'] },
  images: {
    unoptimized: process.env.KUSUMA_WORKER === '1',
    remotePatterns: url
      ? [new URL('/storage/v1/object/public/kusuma/**', url)]
      : [],
    qualities: [75, 90],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          {
            key: 'Content-Security-Policy',
            value:
              "base-uri 'none'; object-src 'none'; frame-ancestors 'none'" +
              (process.env.VERCEL === '1' ? '; upgrade-insecure-requests' : ''),
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]
  },
}
export default config
