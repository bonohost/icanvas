import type { MetadataRoute } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://icanvas.com.br';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/pitch', '/invest', '/flappy'],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
