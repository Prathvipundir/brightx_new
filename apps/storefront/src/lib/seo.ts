import type { Metadata } from 'next';
import { getSeoMeta } from '@/lib/api/catalog';

function robots(value: string): Metadata['robots'] {
  const parts = value.split(',').map((part) => part.trim().toLowerCase());
  return { index: !parts.includes('noindex'), follow: !parts.includes('nofollow') };
}

/**
 * Page metadata resolved by the API's SEO module (explicit SEO entry, then the
 * entity's own SEO fields, then store defaults), with an absolute canonical URL.
 * The layout's title template is applied to the title.
 */
export async function pageMetadata(path: string, fallback: Metadata = {}): Promise<Metadata> {
  const meta = await getSeoMeta(path);
  if (!meta) return fallback;
  const images = meta.ogImage ? [{ url: meta.ogImage }] : undefined;
  return {
    ...fallback,
    title: meta.title,
    description: meta.description,
    keywords: meta.keywords.length ? meta.keywords : undefined,
    alternates: { canonical: meta.canonical },
    robots: robots(meta.robots),
    openGraph: { title: meta.title, description: meta.description, url: meta.canonical, images },
    twitter: { card: images ? 'summary_large_image' : 'summary', title: meta.title, description: meta.description },
  };
}
