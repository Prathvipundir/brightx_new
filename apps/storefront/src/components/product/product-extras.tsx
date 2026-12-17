'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { BadgeCheck, Plus, ThumbsUp } from 'lucide-react';
import { Button, ButtonLink } from '@/components/ui/button';
import { Price, Rating } from '@/components/ui/primitives';
import { TextArea, TextField } from '@/components/ui/form';
import { Modal } from '@/components/ui/interactive';
import { apiGet, apiRequest, ApiError, errorMessage, qs } from '@/lib/api/http';
import { type ApiReviewPage, toReview, toReviewSummary } from '@/lib/api/mappers';
import { api, useShop } from '@/lib/store';
import type { Product, Review, ReviewSummary } from '@/lib/types';
import { cn, formatDate, formatINR } from '@/lib/utils';

type ReviewSort = 'helpful' | 'newest' | 'highest' | 'lowest';
const PAGE_SIZE = 6;

export function Reviews({
  product,
  initialReviews,
  initialSummary,
  initialTotal,
}: {
  product: Pick<Product, 'slug' | 'name'>;
  initialReviews: Review[];
  initialSummary: ReviewSummary;
  initialTotal: number;
}) {
  const user = useShop((state) => state.user);
  const toast = useShop((state) => state.toast);
  const [reviews, setReviews] = useState(initialReviews);
  const [summary, setSummary] = useState(initialSummary);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ReviewSort>('helpful');
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [voted, setVoted] = useState<string[]>([]);
  const [writing, setWriting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [draft, setDraft] = useState({ rating: 0, title: '', body: '', location: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const firstRender = useRef(true);
  const totalReviews = summary.distribution.reduce((sum, value) => sum + value, 0);

  async function load(nextPage: number, append: boolean) {
    setLoading(true);
    try {
      const data = await apiGet<ApiReviewPage>(
        `/catalog/products/${encodeURIComponent(product.slug)}/reviews${qs({
          page: nextPage,
          pageSize: PAGE_SIZE,
          sort,
          rating: starFilter ?? undefined,
        })}`,
      );
      const items = data.data.map(toReview);
      setReviews((current) => (append ? [...current, ...items] : items));
      setSummary(toReviewSummary(data.summary));
      setTotal(data.meta.totalItems);
      setPage(nextPage);
    } catch (error) {
      toast({ title: 'Could not load reviews', description: errorMessage(error), tone: 'error' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    void load(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort, starFilter]);

  async function markHelpful(id: string) {
    if (voted.includes(id)) return;
    setVoted((list) => [...list, id]);
    try {
      await apiRequest(`/reviews/${id}/helpful`, { method: 'POST' });
    } catch {
      setVoted((list) => list.filter((value) => value !== id));
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!draft.rating) next.rating = 'Choose a star rating.';
    if (draft.title.trim().length < 3) next.title = 'Add a short headline.';
    if (draft.body.trim().length < 10) next.body = 'Tell us a little more (at least 10 characters).';
    setErrors(next);
    if (Object.keys(next).length) return;
    setSubmitting(true);
    try {
      const review = await api<{ status: string }>(`/catalog/products/${encodeURIComponent(product.slug)}/reviews`, {
        method: 'POST',
        body: {
          rating: draft.rating,
          title: draft.title.trim(),
          body: draft.body.trim(),
          location: draft.location.trim() || undefined,
        },
      });
      setWriting(false);
      setDraft({ rating: 0, title: '', body: '', location: '' });
      if (review.status === 'APPROVED') {
        toast({ title: 'Thank you for your review', description: 'It is now live.', tone: 'success' });
        setSort('newest');
        setStarFilter(null);
        void load(1, false);
      } else {
        toast({
          title: 'Thank you for your review',
          description: 'It will appear once our team has checked it.',
          tone: 'success',
        });
      }
    } catch (error) {
      const message =
        error instanceof ApiError && error.status === 403
          ? 'Reviews are open to customers who have received this product.'
          : errorMessage(error);
      toast({ title: 'Could not submit your review', description: message, tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-12 lg:grid-cols-[320px_1fr] lg:gap-20">
      <div>
        <p className="font-display text-7xl leading-none">{summary.average.toFixed(1)}</p>
        <Rating value={summary.average} size="md" className="mt-3" />
        <p className="text-muted mt-2 text-sm">
          Based on {summary.count.toLocaleString('en-IN')} review{summary.count === 1 ? '' : 's'}
        </p>
        <div className="mt-8 space-y-2.5">
          {summary.distribution.map((count, index) => {
            const stars = 5 - index;
            return (
              <button
                key={stars}
                type="button"
                onClick={() => setStarFilter(starFilter === stars ? null : stars)}
                className={cn(
                  'flex w-full items-center gap-3 text-xs transition-opacity',
                  starFilter && starFilter !== stars && 'opacity-40',
                )}
                aria-pressed={starFilter === stars}
              >
                <span className="w-6 text-left">{stars}★</span>
                <span className="bg-line h-1 flex-1">
                  <span
                    className="bg-ink block h-full"
                    style={{ width: `${totalReviews ? (count / totalReviews) * 100 : 0}%` }}
                  />
                </span>
                <span className="text-muted w-10 text-right">{count}</span>
              </button>
            );
          })}
        </div>
        {user ? (
          <Button variant="outline" className="mt-8 w-full" onClick={() => setWriting(true)}>
            Write a review
          </Button>
        ) : (
          <ButtonLink variant="outline" className="mt-8 w-full" href={`/login?next=/products/${product.slug}`}>
            Sign in to write a review
          </ButtonLink>
        )}
      </div>

      <div>
        <div className="border-line mb-6 flex items-center justify-between gap-4 border-b pb-4">
          <p className="text-muted text-sm" aria-live="polite">
            {starFilter
              ? `${total} ${starFilter}-star review${total === 1 ? '' : 's'}`
              : `Showing ${reviews.length} of ${total.toLocaleString('en-IN')}`}
          </p>
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as ReviewSort)}
            className="bg-transparent text-xs tracking-[0.12em] uppercase focus:outline-none"
            aria-label="Sort reviews"
          >
            <option value="helpful">Most helpful</option>
            <option value="newest">Most recent</option>
            <option value="highest">Highest rated</option>
            <option value="lowest">Lowest rated</option>
          </select>
        </div>
        <ul className={cn('divide-line divide-y transition-opacity', loading && 'opacity-50')}>
          {reviews.map((review) => {
            const marked = voted.includes(review.id);
            return (
              <li key={review.id} className="animate-fade-in py-8 first:pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Rating value={review.rating} />
                  <span className="text-muted text-xs">{formatDate(review.date)}</span>
                </div>
                <h3 className="mt-3 font-medium">{review.title}</h3>
                <p className="text-ink-soft mt-2 text-sm leading-6 whitespace-pre-line">{review.body}</p>
                {review.reply && (
                  <div className="bg-paper border-line mt-4 border-l-2 p-4 text-sm">
                    <p className="text-muted text-[11px] tracking-[0.14em] uppercase">Reply from the store</p>
                    <p className="text-ink-soft mt-1 leading-6">{review.reply}</p>
                  </div>
                )}
                <div className="text-muted mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                  <span className="text-ink">{review.author}</span>
                  {review.location && <span>{review.location}</span>}
                  {review.verified && (
                    <span className="text-success flex items-center gap-1">
                      <BadgeCheck className="size-3.5" /> Verified buyer
                    </span>
                  )}
                  {review.variant && <span>{review.variant}</span>}
                  <button
                    type="button"
                    onClick={() => void markHelpful(review.id)}
                    disabled={marked}
                    className={cn(
                      'hover:text-ink ml-auto flex items-center gap-1.5 transition-colors',
                      marked && 'text-ink',
                    )}
                    aria-pressed={marked}
                  >
                    <ThumbsUp className={cn('size-3.5', marked && 'fill-current')} /> Helpful (
                    {review.helpful + (marked ? 1 : 0)})
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {reviews.length === 0 && !loading && (
          <p className="text-muted py-12 text-center text-sm">
            {starFilter ? 'No reviews with this rating yet.' : 'No reviews yet. Be the first to share your thoughts.'}
          </p>
        )}
        {reviews.length < total && (
          <div className="mt-6 text-center">
            <Button variant="outline" loading={loading} onClick={() => void load(page + 1, true)}>
              Show more reviews
            </Button>
          </div>
        )}
      </div>

      <Modal open={writing} onClose={() => setWriting(false)} title={`Review ${product.name}`}>
        <form onSubmit={(event) => void submit(event)} className="space-y-5" noValidate>
          <div>
            <p className="text-ink-soft mb-2 text-xs font-medium tracking-wide">Your rating</p>
            <div className="flex gap-1" role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={draft.rating === value}
                  aria-label={`${value} star${value > 1 ? 's' : ''}`}
                  onClick={() => setDraft({ ...draft, rating: value })}
                  className={cn(
                    'text-3xl transition-transform hover:scale-110',
                    value <= draft.rating ? 'text-gold' : 'text-line-strong',
                  )}
                >
                  ★
                </button>
              ))}
            </div>
            {errors.rating && <p className="text-danger mt-2 text-xs">{errors.rating}</p>}
          </div>
          <TextField
            label="Headline"
            maxLength={120}
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            error={errors.title}
          />
          <TextArea
            label="Your review"
            maxLength={4000}
            value={draft.body}
            onChange={(event) => setDraft({ ...draft, body: event.target.value })}
            error={errors.body}
          />
          <TextField
            label="City (optional)"
            maxLength={120}
            value={draft.location}
            onChange={(event) => setDraft({ ...draft, location: event.target.value })}
          />
          <Button type="submit" className="w-full" loading={submitting}>
            Submit review
          </Button>
        </form>
      </Modal>
    </div>
  );
}

/** A bundle of items that each have a single option, so they can go straight into the bag. */
export function FrequentlyBoughtTogether({
  product,
  variantId,
  extras,
}: {
  product: Product;
  /** The variant of the main product to add (only when it has a single option). */
  variantId: string | null;
  extras: Product[];
}) {
  const addToCart = useShop((state) => state.addToCart);
  const toast = useShop((state) => state.toast);
  const bundle = [product, ...extras];
  const [selected, setSelected] = useState(bundle.map((item) => item.id));
  const [adding, setAdding] = useState(false);
  const chosen = bundle.filter((item) => selected.includes(item.id));
  const total = chosen.reduce((sum, item) => sum + item.price, 0);
  const mrp = chosen.reduce((sum, item) => sum + item.mrp, 0);

  if (extras.length === 0 || !variantId) return null;

  async function addAll() {
    setAdding(true);
    let added = 0;
    for (const item of chosen) {
      const id = item.id === product.id ? variantId : item.defaultVariantId;
      if (id && (await addToCart({ variantId: id }))) added += 1;
    }
    setAdding(false);
    if (added) {
      toast({
        title: `${added} item${added === 1 ? '' : 's'} added to your cart`,
        tone: added === chosen.length ? 'success' : 'default',
        description: added === chosen.length ? undefined : 'Some items could not be added.',
      });
    }
  }

  return (
    <div className="bg-paper ring-line grid gap-10 p-6 ring-1 md:p-10 lg:grid-cols-[1fr_320px] lg:items-center">
      <div className="flex flex-wrap items-center gap-3 md:gap-5">
        {bundle.map((item, index) => (
          <div key={item.id} className="flex items-center gap-3 md:gap-5">
            {index > 0 && <Plus className="text-subtle size-5 shrink-0" />}
            <label
              className={cn(
                'group relative block w-28 cursor-pointer transition-opacity md:w-40',
                !selected.includes(item.id) && 'opacity-40',
              )}
            >
              <div className="bg-sand relative aspect-[4/5] overflow-hidden">
                {item.images[0] && (
                  <Image
                    src={item.images[0]}
                    alt={item.name}
                    fill
                    sizes="160px"
                    className="object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                )}
              </div>
              <input
                type="checkbox"
                checked={selected.includes(item.id)}
                disabled={index === 0}
                onChange={() =>
                  setSelected((list) =>
                    list.includes(item.id) ? list.filter((id) => id !== item.id) : [...list, item.id],
                  )
                }
                className="accent-ink absolute top-2 left-2 size-4"
                aria-label={`Include ${item.name}`}
              />
              <p className="text-muted mt-2 text-[10px] tracking-[0.14em] uppercase">{item.brandName}</p>
              <Link href={`/products/${item.slug}`} className="line-clamp-2 text-xs leading-4 hover:underline">
                {index === 0 ? 'This item: ' : ''}
                {item.name}
              </Link>
              <Price price={item.price} mrp={item.mrp} className="mt-1" />
            </label>
          </div>
        ))}
      </div>
      <div className="border-line lg:border-l lg:pl-10">
        <p className="text-muted text-xs tracking-[0.14em] uppercase">Total for {chosen.length} items</p>
        <p className="font-display mt-2 text-4xl">{formatINR(total)}</p>
        {mrp > total && <p className="text-success mt-1 text-sm">You save {formatINR(mrp - total)}</p>}
        <Button className="mt-6 w-full" loading={adding} onClick={() => void addAll()}>
          Add selected to cart
        </Button>
      </div>
    </div>
  );
}
