import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: 'https://espaicrea.cat',
      changeFrequency: 'monthly',
      priority: 1,
    },
    {
      url: 'https://espaicrea.cat/about',
      changeFrequency: 'monthly',
      priority: 0.9,
    },
    ...['projects', 'sessions', 'makers'].map((route) => ({
      url: `https://espaicrea.cat/${route}`,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ];
}
