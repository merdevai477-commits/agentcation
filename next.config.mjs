/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  // Hide the Next.js route badge in development
  devIndicators: false,
  serverExternalPackages: ['@whiskeysockets/baileys', 'pino', 'qrcode', '@prisma/client'],
  experimental: {
    agentUpgrade: 'security',
  },
  async headers() {
    return [
      {
        source: '/dashboard/devuse',
        headers: [
          {
            key: 'Content-Security-Policy',
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' https://*.clerk.accounts.dev https://clerk.agintication.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://img.clerk.com; media-src 'self' blob:; connect-src 'self' https://*.clerk.accounts.dev https://clerk.agintication.com; frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
          { key: 'Permissions-Policy', value: 'microphone=(self)' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ]
  },
}

export default nextConfig
