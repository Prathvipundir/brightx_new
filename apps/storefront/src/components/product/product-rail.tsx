'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { ProductCard } from './product-card';
import type { Product } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Horizontally scrolling row of product cards with arrow controls. */
export function ProductRail({ products, className }: { products: Product[]; className?: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const update = () =>
      setEdges({
        start: node.scrollLeft <= 4,
        end: node.scrollLeft + node.clientWidth >= node.scrollWidth - 4,
      });
    update();
    node.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      node.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  function scrollBy(direction: 1 | -1) {
    const node = scroller.current;
    if (!node) return;
    node.scrollBy({ left: direction * node.clientWidth * 0.8, behavior: 'smooth' });
  }

  const arrow =
    'grid size-11 place-items-center rounded-full bg-paper ring-1 ring-line transition-all duration-300 hover:bg-ink hover:text-ivory hover:ring-ink disabled:pointer-events-none disabled:opacity-30';

  return (
    <div className={cn('relative', className)}>
      <div className="absolute -top-[4.5rem] right-0 hidden gap-2 md:flex">
        <button
          type="button"
          className={arrow}
          onClick={() => scrollBy(-1)}
          disabled={edges.start}
          aria-label="Scroll back"
        >
          <ArrowLeft className="size-4" />
        </button>
        <button
          type="button"
          className={arrow}
          onClick={() => scrollBy(1)}
          disabled={edges.end}
          aria-label="Scroll forward"
        >
          <ArrowRight className="size-4" />
        </button>
      </div>
      <div
        ref={scroller}
        className="-mx-5 flex snap-x snap-mandatory scroll-px-5 scrollbar-none gap-4 overflow-x-auto px-5 sm:-mx-8 sm:scroll-px-8 sm:px-8 md:gap-6 lg:-mx-12 lg:scroll-px-12 lg:px-12"
      >
        {products.map((product, index) => (
          <div
            key={product.id}
            className="w-[70%] shrink-0 snap-start sm:w-[42%] md:w-[30%] lg:w-[23%]"
          >
            <ProductCard
              product={product}
              priority={index < 2}
              sizes="(min-width: 1024px) 23vw, (min-width: 768px) 30vw, 70vw"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProductGrid({ products, className }: { products: Product[]; className?: string }) {
  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:gap-5 xl:grid-cols-4',
        className,
      )}
    >
      {products.map((product, index) => (
        <ProductCard key={product.id} product={product} priority={index < 4} />
      ))}
    </div>
  );
}
