import type { MetadataRoute } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://icanvas.com.br';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const routes = [
    { path: '/', priority: 1.0, changeFrequency: 'weekly' as const },
    { path: '/studio', priority: 0.9, changeFrequency: 'weekly' as const },
    { path: '/mug-coffee', priority: 0.9, changeFrequency: 'weekly' as const },
    { path: '/tour360', priority: 0.8, changeFrequency: 'weekly' as const },
    { path: '/gallery360', priority: 0.8, changeFrequency: 'weekly' as const },
    { path: '/360-viewer', priority: 0.7, changeFrequency: 'monthly' as const },
    { path: '/showroom', priority: 0.7, changeFrequency: 'monthly' as const },
    { path: '/sofa-customizer', priority: 0.7, changeFrequency: 'monthly' as const },
  ];

  return routes.map((route) => ({
    url: `${BASE_URL}${route.path}`,
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
