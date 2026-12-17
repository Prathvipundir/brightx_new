'use client';

import Image from 'next/image';
import { useCallback, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import { useOverlay } from '@/components/ui/interactive';
import { cn } from '@/lib/utils';

export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [lightbox, setLightbox] = useState(false);
  const closeLightbox = useCallback(() => setLightbox(false), []);
  useOverlay(lightbox, closeLightbox);
  const touchStart = useRef<number | null>(null);

  const go = (direction: 1 | -1) =>
    setActive((index) => (index + direction + images.length) % images.length);

  return (
    <div className="flex flex-col-reverse gap-4 lg:flex-row">
      {/* Thumbnails */}
      <div className="flex scrollbar-none gap-3 overflow-x-auto lg:w-20 lg:flex-col lg:overflow-visible">
        {images.map((src, index) => (
          <button
            key={src}
            type="button"
            onClick={() => setActive(index)}
            aria-label={`Show image ${index + 1} of ${images.length}`}
            aria-current={active === index}
            className={cn(
              'bg-mint-soft/60 relative aspect-square w-16 shrink-0 overflow-hidden rounded-xl transition-all duration-300 lg:w-full',
              active === index
                ? 'ring-ink ring-offset-ivory ring-1 ring-offset-2'
                : 'opacity-60 hover:opacity-100',
            )}
          >
            <Image src={src} alt="" fill sizes="80px" className="object-contain p-1" />
          </button>
        ))}
      </div>

      {/* Main image with hover zoom */}
      <div className="relative flex-1">
        <div
          className="group bg-mint-soft/60 relative aspect-square cursor-zoom-in overflow-hidden rounded-[var(--radius-card)]"
          onMouseMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setZoom({
              x: ((event.clientX - rect.left) / rect.width) * 100,
              y: ((event.clientY - rect.top) / rect.height) * 100,
            });
          }}
          onMouseLeave={() => setZoom(null)}
          onClick={() => setLightbox(true)}
          onTouchStart={(event) => (touchStart.current = event.touches[0]?.clientX ?? null)}
          onTouchEnd={(event) => {
            if (touchStart.current === null) return;
            const delta = (event.changedTouches[0]?.clientX ?? 0) - touchStart.current;
            if (Math.abs(delta) > 40) go(delta < 0 ? 1 : -1);
            touchStart.current = null;
          }}
        >
          {images.map((src, index) => (
            <Image
              key={src}
              src={src}
              alt={index === 0 ? name : `${name}, view ${index + 1}`}
              fill
              priority={index === 0}
              sizes="(min-width: 1024px) 50vw, 100vw"
              className={cn(
                'ease-premium object-contain p-6 transition-[opacity,transform] duration-700 sm:p-10',
                active === index ? 'opacity-100' : 'opacity-0',
              )}
              style={
                active === index && zoom
                  ? {
                      transform: 'scale(2.2)',
                      transformOrigin: `${zoom.x}% ${zoom.y}%`,
                      transitionDuration: '300ms',
                    }
                  : undefined
              }
            />
          ))}
          <span className="bg-paper/90 pointer-events-none absolute right-4 bottom-4 flex items-center gap-2 px-3 py-2 text-[11px] tracking-[0.14em] uppercase opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 max-lg:opacity-100">
            <Expand className="size-3.5" /> <span className="max-lg:hidden">Hover to zoom · </span>
            Click to expand
          </span>
        </div>

        {/* Mobile arrows + dots */}
        <div className="mt-4 flex items-center justify-center gap-2 lg:hidden">
          {images.map((src, index) => (
            <span
              key={src}
              className={cn(
                'h-0.5 transition-all duration-500',
                active === index ? 'bg-ink w-8' : 'bg-line-strong w-4',
              )}
            />
          ))}
        </div>
      </div>

      {lightbox && (
        <div
          className="animate-fade-in bg-ivory fixed inset-0 z-[90] flex flex-col"
          role="dialog"
          aria-modal
          aria-label={`${name} images`}
        >
          <div className="flex items-center justify-between px-6 py-4">
            <p className="text-muted text-xs tracking-[0.16em] uppercase">
              {active + 1} / {images.length}
            </p>
            <button type="button" onClick={closeLightbox} className="p-2" aria-label="Close">
              <X className="size-6" />
            </button>
          </div>
          <div className="relative flex-1">
            <Image src={images[active]!} alt={name} fill sizes="100vw" className="object-contain" />
            <button
              type="button"
              onClick={() => go(-1)}
              className="bg-paper shadow-soft absolute top-1/2 left-4 grid size-12 -translate-y-1/2 place-items-center rounded-full"
              aria-label="Previous image"
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              className="bg-paper shadow-soft absolute top-1/2 right-4 grid size-12 -translate-y-1/2 place-items-center rounded-full"
              aria-label="Next image"
            >
              <ChevronRight className="size-5" />
            </button>
          </div>
          <div className="flex justify-center gap-3 p-4">
            {images.map((src, index) => (
              <button
                key={src}
                type="button"
                onClick={() => setActive(index)}
                className={cn(
                  'relative h-16 w-13 overflow-hidden',
                  active === index ? 'ring-ink ring-1' : 'opacity-50',
                )}
                aria-label={`Image ${index + 1}`}
              >
                <Image src={src} alt="" fill sizes="52px" className="object-contain" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
