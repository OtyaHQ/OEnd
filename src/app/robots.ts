import type { MetadataRoute } from 'next'
import { PRIVATE_WEB_PATHS } from '@/lib/private-web-policy.mjs'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          ...PRIVATE_WEB_PATHS,
          '/telegram',
          '/apk/',
          '/apps/played',
          '/apps/otya-player/changelog',
        ],
      },
    ],
    sitemap: 'https://otya.site/sitemap.xml',
  }
}

