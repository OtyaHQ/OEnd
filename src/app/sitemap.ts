import type { MetadataRoute } from 'next'

const BASE = 'https://otya.site'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: BASE,                              changeFrequency: 'daily',   priority: 1.0 },
    { url: `${BASE}/apps`,                  changeFrequency: 'weekly',  priority: 0.9 },
    { url: `${BASE}/company`,               changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/shop`,                  changeFrequency: 'monthly', priority: 0.85 },
    { url: `${BASE}/omy-play`,              changeFrequency: 'weekly',  priority: 0.95 },
    { url: `${BASE}/download/omy-play`,     changeFrequency: 'weekly',  priority: 0.85 },
    { url: `${BASE}/music`,                 changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${BASE}/docs`,                  changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${BASE}/developers`,            changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/blog`,                  changeFrequency: 'weekly',  priority: 0.7 },
    { url: `${BASE}/help`,                  changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/status`,                changeFrequency: 'hourly',  priority: 0.6 },
    { url: `${BASE}/official`,              changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/press`,                 changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/delete-account`,        changeFrequency: 'yearly',  priority: 0.45 },
    { url: `${BASE}/privacy`,               changeFrequency: 'yearly',  priority: 0.4 },
    { url: `${BASE}/terms`,                 changeFrequency: 'yearly',  priority: 0.4 },
  ]
}
