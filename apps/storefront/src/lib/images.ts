/**
 * Builds Unsplash CDN URLs. `w`, `q` and `auto` are added by the next/image
 * loader (lib/image-loader.ts); this sets crop, aspect ratio and focal zoom.
 */
export interface PhotoCrop {
  /** Aspect ratio, e.g. "4:5". */
  ar?: string;
  /** Focal point x (0-1). */
  x?: number;
  /** Focal point y (0-1). */
  y?: number;
  /** Zoom factor at the focal point (1 = none). */
  zoom?: number;
}

export function photo(id: string, { ar = '4:5', x, y, zoom }: PhotoCrop = {}): string {
  const params = new URLSearchParams({ fit: 'crop', ar });
  if (x !== undefined || y !== undefined || zoom !== undefined) {
    params.set('crop', 'focalpoint');
    params.set('fp-x', String(x ?? 0.5));
    params.set('fp-y', String(y ?? 0.5));
    if (zoom) params.set('fp-z', String(zoom));
  }
  return `https://images.unsplash.com/photo-${id}?${params.toString()}`;
}

/** Lifestyle photography (Unsplash), each reviewed to show no other brand's products. */
export const editorial = {
  livingRoom: '1586023492125-27b2c045efd7',
  kitchen: '1556911220-bff31c812dba',
  bathroom: '1620626011761-996317b8d101',
} as const;
