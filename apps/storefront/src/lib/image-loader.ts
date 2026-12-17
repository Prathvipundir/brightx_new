import type { ImageLoaderProps } from 'next/image';

/**
 * next/image loader for the Unsplash (imgix) CDN: the CDN resizes, crops and
 * picks the best format (AVIF/WebP), so the Next.js image optimizer is not used.
 */
export default function unsplashLoader({ src, width, quality }: ImageLoaderProps): string {
  if (!src.startsWith('https://images.unsplash.com/')) return src;

  const url = new URL(src);
  url.searchParams.set('w', String(width));
  url.searchParams.set('q', String(quality ?? 75));
  url.searchParams.set('auto', 'format');
  return url.toString();
}
