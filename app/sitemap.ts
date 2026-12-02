import type { MetadataRoute } from 'next'

const siteUrl = process.env.APP_URL || 'https://agintication.com'

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = ['', '/docs', '/privacy', '/terms', '/data-deletion']
  return routes.map((route) => ({
    url: `${siteUrl}${route}`,
    changeFrequency: route === '' ? 'weekly' : 'monthly',
    priority: route === '' ? 1 : 0.6,
  }))
}
