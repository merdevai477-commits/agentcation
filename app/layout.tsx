import { ClerkProvider } from '@clerk/nextjs'
import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { IBM_Plex_Mono, IBM_Plex_Sans, IBM_Plex_Sans_Arabic } from 'next/font/google'
import { clerkAppearance } from '@/lib/clerk-appearance'
import { DesktopShellChrome } from '@/components/desktop-shell-chrome'
import './globals.css'

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-arabic',
  display: 'swap',
})

const plex = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex',
  display: 'swap',
})

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-plex-mono',
  display: 'swap',
})

const siteUrl = process.env.APP_URL || 'https://agintication.com'
const siteDescription =
  'AI agents that answer your customers on WhatsApp, Instagram and Messenger, and turn production errors into reviewed pull requests. Arabic and English.'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'Agentication — Get. Integrate. Grow.',
  description: siteDescription,
  applicationName: 'Agentication',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Agentication',
  },
  keywords: ['AI agents', 'WhatsApp AI', 'customer support automation', 'AI incident response', 'Sentry', 'GitHub', 'وكلاء ذكاء اصطناعي', 'رد آلي واتساب'],
  openGraph: {
    type: 'website',
    siteName: 'Agentication',
    url: '/',
    title: 'Agentication — AI agents for customer chat and engineering',
    description: siteDescription,
    locale: 'en_US',
    alternateLocale: ['ar_EG'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Agentication — AI agents for customer chat and engineering',
    description: siteDescription,
  },
  robots: { index: true, follow: true },
  icons: {
    icon: [
      { url: '/logo.svg', type: 'image/svg+xml' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon-32x32.png',
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: 'white' },
    { media: '(prefers-color-scheme: dark)', color: 'black' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${plexArabic.variable} ${plex.variable} ${plexMono.variable} antialiased`}>
        <ClerkProvider appearance={clerkAppearance}>
          <DesktopShellChrome>{children}</DesktopShellChrome>
          {process.env.NODE_ENV === 'production' && <Analytics />}
        </ClerkProvider>
      </body>
    </html>
  )
}
