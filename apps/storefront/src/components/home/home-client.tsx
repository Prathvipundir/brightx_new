'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Quote } from 'lucide-react';
import type { FeaturedReview } from '@/lib/api/catalog';
import { cn } from '@/lib/utils';

/** Slider of genuine, approved customer reviews chosen in the admin. */
export function Testimonials({ reviews }: { reviews: FeaturedReview[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = reviews.length;

  useEffect(() => {
    if (count < 2 || paused) return;
    const timer = setInterval(() => setIndex((value) => (value + 1) % count), 7000);
    return () => clearInterval(timer);
  }, [count, paused]);

  if (!count) return null;
  const go = (direction: 1 | -1) => setIndex((value) => (value + direction + count) % count);
  const review = reviews[index]!;

  return (
    <div
      className="bg-paper ring-line mx-auto max-w-3xl rounded-[var(--radius-card)] p-8 text-center ring-1 md:p-12"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <Quote className="text-mint mx-auto size-8" strokeWidth={1.5} />
      <figure key={review.id} className="animate-fade-in" aria-live="polite">
        <blockquote className="font-display mt-6 text-xl leading-snug md:text-2xl">“{review.body}”</blockquote>
        <figcaption className="mt-6 text-sm">
          <span className="font-medium">{review.author}</span>
          {review.location && <span className="text-muted">, {review.location}</span>}
          <Link href={`/products/${review.product.slug}`} className="text-forest mt-1 block text-xs hover:underline">
            on {review.product.name}
          </Link>
        </figcaption>
      </figure>
      {count > 1 && (
        <div className="mt-8 flex items-center justify-center gap-5">
          <button
            type="button"
            onClick={() => go(-1)}
            className="ring-line hover:ring-forest hover:text-forest grid size-10 place-items-center rounded-full ring-1"
            aria-label="Previous review"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div className="flex gap-2">
            {reviews.map((item, dot) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setIndex(dot)}
                className={cn('h-1.5 rounded-full transition-all duration-300', dot === index ? 'bg-forest w-6' : 'bg-line-strong w-1.5')}
                aria-label={`Show review ${dot + 1}`}
                aria-current={dot === index}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => go(1)}
            className="ring-line hover:ring-forest hover:text-forest grid size-10 place-items-center rounded-full ring-1"
            aria-label="Next review"
          >
            <ArrowRight className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}
