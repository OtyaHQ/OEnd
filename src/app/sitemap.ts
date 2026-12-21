import type { MetadataRoute } from 'next'

const BASE = 'https://otya.site'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${BASE}/`, changeFrequency: 'daily', priority: 1.0 },
    { url: `${BASE}/company/`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/apps/`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/shop/`, changeFrequency: 'monthly', priority: 0.85 },
    { url: `${BASE}/omy-play/`, changeFrequency: 'weekly', priority: 0.95 },
    { url: `${BASE}/music/`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${BASE}/download/omy-play/`, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${BASE}/official/`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/press/`, changeFrequency: 'monthly', priority: 0.75 },
    { url: `${BASE}/developers/`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/blog/`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${BASE}/help/`, changeFrequency: 'monthly', priority: 0.65 },
    { url: `${BASE}/docs/`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/status/`, changeFrequency: 'daily', priority: 0.65 },
    { url: `${BASE}/delete-account/`, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${BASE}/privacy/`, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${BASE}/terms/`, changeFrequency: 'yearly', priority: 0.4 },
  ]
}

