'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Clock, Search, TrendingUp, X } from 'lucide-react';
import { Container } from '@/components/ui/primitives';
import { useOverlay } from '@/components/ui/interactive';
import { apiGet, qs } from '@/lib/api/http';
import { type ApiPaged, type ApiProductSummary, toProduct } from '@/lib/api/mappers';
import { useShop } from '@/lib/store';
import type { Category, Product } from '@/lib/types';

interface SearchResults {
  query: string;
  products: Product[];
  categories: { slug: string; name: string }[];
  brands: { slug: string; name: string }[];
  total: number;
}

const EMPTY: Omit<SearchResults, 'query'> = { products: [], categories: [], brands: [], total: 0 };

/** Catalogue search through the API (products ranked by relevance, plus matching categories and brands). */
export async function searchCatalog(query: string, signal?: AbortSignal): Promise<SearchResults> {
  const [page, suggest] = await Promise.all([
    apiGet<ApiPaged<ApiProductSummary>>(`/catalog/products${qs({ q: query, pageSize: 5 })}`, { signal }),
    apiGet<{ categories: { slug: string; name: string }[]; brands: { slug: string; name: string }[] }>(
      `/catalog/suggest${qs({ q: query })}`,
      { signal },
    ),
  ]);
  return { query, products: page.data.map(toProduct), total: page.meta.totalItems, categories: suggest.categories, brands: suggest.brands };
}
import { cn, formatINR } from '@/lib/utils';

function Highlight({ text, query }: { text: string; query: string }) {
  const term = query.trim().split(/\s+/)[0];
  if (!term) return <>{text}</>;
  const index = text.toLowerCase().indexOf(term.toLowerCase());
  if (index < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark className="text-ink bg-transparent font-semibold">
        {text.slice(index, index + term.length)}
      </mark>
      {text.slice(index + term.length)}
    </>
  );
}

export function SearchOverlay({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const open = useShop((state) => state.searchOpen);
  const setOpen = useShop((state) => state.setSearchOpen);
  const recent = useShop((state) => state.recentSearches);
  const addRecent = useShop((state) => state.addRecentSearch);
  const clearRecent = useShop((state) => state.clearRecentSearches);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
    setHighlighted(-1);
  }, [setOpen]);
  useOverlay(open, close);

  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 50);
  }, [open]);

  // Cmd/Ctrl + K opens search anywhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  const [data, setData] = useState<SearchResults | null>(null);
  const trimmed = query.trim();
  useEffect(() => {
    if (trimmed.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchCatalog(trimmed, controller.signal)
        .then(setData)
        .catch(() => undefined);
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);
  const loading = trimmed.length >= 2 && data?.query !== trimmed;
  const results = data && data.query === trimmed ? data : EMPTY;
  const popularTerms = useMemo(
    () => [...new Set(categories.flatMap((category) => category.subcategories.slice(0, 1)))].slice(0, 8),
    [categories],
  );

  const flat = useMemo(
    () => [
      ...results.products.map((item) => `/products/${item.slug}`),
      ...results.categories.map((item) => `/category/${item.slug}`),
      ...results.brands.map((item) => `/brands/${item.slug}`),
    ],
    [results],
  );

  function submit(term = query) {
    const value = term.trim();
    if (!value) return;
    addRecent(value);
    close();
    router.push(`/search?q=${encodeURIComponent(value)}`);
  }

  function go(href: string) {
    if (query.trim()) addRecent(query.trim());
    close();
    router.push(href);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal aria-label="Search">
      <button
        type="button"
        className="animate-fade-in bg-ink/30 absolute inset-0 backdrop-blur-[2px]"
        onClick={close}
        aria-label="Close search"
      />
      <div className="animate-fade-in bg-ivory shadow-lift relative max-h-[100dvh] overflow-y-auto pb-10">
        <Container>
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              if (highlighted >= 0 && flat[highlighted]) go(flat[highlighted]);
              else submit();
            }}
            className="border-ink flex items-center gap-4 border-b py-5 md:py-8"
          >
            <Search className="size-5 shrink-0 md:size-6" />
            <input
              ref={input}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setHighlighted(-1);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setHighlighted((index) => Math.min(flat.length - 1, index + 1));
                }
                if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setHighlighted((index) => Math.max(-1, index - 1));
                }
              }}
              placeholder="Search for bags, brands, gifts…"
              className="font-display placeholder:text-subtle min-w-0 flex-1 bg-transparent text-3xl focus:outline-none md:text-5xl"
              aria-label="Search the store"
              aria-autocomplete="list"
              aria-controls="search-suggestions"
              aria-activedescendant={highlighted >= 0 ? `suggestion-${highlighted}` : undefined}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-muted hover:text-ink text-xs tracking-[0.14em] uppercase"
              >
                Clear
              </button>
            )}
            <button type="button" onClick={close} className="p-1" aria-label="Close search">
              <X className="size-6" />
            </button>
          </form>

          <div id="search-suggestions" className="pt-8">
            {!query.trim() ? (
              <div className="grid gap-10 md:grid-cols-[1fr_2fr]">
                <div className="space-y-8">
                  {recent.length > 0 && (
                    <div>
                      <div className="mb-4 flex items-center justify-between">
                        <p className="text-eyebrow text-muted uppercase">Recent</p>
                        <button
                          type="button"
                          onClick={clearRecent}
                          className="text-muted hover:text-ink text-xs underline underline-offset-4"
                        >
                          Clear
                        </button>
                      </div>
                      <ul className="space-y-2.5">
                        {recent.map((term) => (
                          <li key={term}>
                            <button
                              type="button"
                              onClick={() => submit(term)}
                              className="hover:text-clay flex items-center gap-3 text-sm"
                            >
                              <Clock className="text-subtle size-3.5" /> {term}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div>
                    <p className="text-eyebrow text-muted mb-4 uppercase">Popular in the store</p>
                    <div className="flex flex-wrap gap-2">
                      {popularTerms.map((term) => (
                        <button
                          key={term}
                          type="button"
                          onClick={() => submit(term)}
                          className="ring-line hover:bg-ink hover:text-ivory hover:ring-ink flex h-9 items-center gap-2 rounded-full px-4 text-sm ring-1 transition-colors"
                        >
                          <TrendingUp className="size-3.5" /> {term}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div>
                  <p className="text-eyebrow text-muted mb-4 uppercase">Shop by category</p>
                  <div className="grid grid-cols-3 gap-3 md:grid-cols-5">
                    {categories.slice(0, 5).map((category) => (
                      <button
                        key={category.slug}
                        type="button"
                        onClick={() => go(`/category/${category.slug}`)}
                        className="group text-left"
                      >
                        <div className="bg-sand relative aspect-[4/5] overflow-hidden">
                          <Image
                            src={category.image}
                            alt=""
                            fill
                            sizes="160px"
                            className="object-cover transition-transform duration-700 group-hover:scale-105"
                          />
                        </div>
                        <p className="mt-2 text-xs">{category.name}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : loading ? (
              <p className="text-muted py-10 text-center text-sm" aria-live="polite">
                Searching…
              </p>
            ) : results.total === 0 &&
              results.categories.length === 0 &&
              results.brands.length === 0 ? (
              <div className="py-10 text-center">
                <p className="font-display text-3xl">No results for “{query}”</p>
                <p className="text-muted mt-3 text-sm">
                  Check the spelling, or try a broader term like “bag” or “dress”.
                </p>
              </div>
            ) : (
              <div className="grid gap-10 md:grid-cols-[2fr_1fr]">
                <div>
                  <p className="text-eyebrow text-muted mb-4 uppercase">Products</p>
                  <ul className="divide-line divide-y">
                    {results.products.map((product, index) => (
                      <li key={product.id}>
                        <button
                          id={`suggestion-${index}`}
                          type="button"
                          onClick={() => go(`/products/${product.slug}`)}
                          onMouseEnter={() => setHighlighted(index)}
                          className={cn(
                            'flex w-full items-center gap-4 py-3 text-left transition-colors',
                            highlighted === index && 'bg-sand/60',
                          )}
                        >
                          <div className="bg-sand relative h-16 w-13 shrink-0 overflow-hidden">
                            <Image
                              src={product.images[0]!}
                              alt=""
                              fill
                              sizes="52px"
                              className="object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-muted text-[10px] tracking-[0.14em] uppercase">
                              {product.brandName}
                            </p>
                            <p className="text-ink-soft truncate text-sm">
                              <Highlight text={product.name} query={query} />
                            </p>
                          </div>
                          <span className="text-sm">{formatINR(product.price)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {results.total > 0 && (
                    <button
                      type="button"
                      onClick={() => submit()}
                      className="mt-6 flex items-center gap-2 text-xs tracking-[0.14em] uppercase underline underline-offset-4"
                    >
                      See all {results.total} results <ArrowUpRight className="size-3.5" />
                    </button>
                  )}
                </div>
                <div className="space-y-8">
                  {results.categories.length > 0 && (
                    <div>
                      <p className="text-eyebrow text-muted mb-4 uppercase">Categories</p>
                      <ul className="space-y-2.5">
                        {results.categories.map((category, index) => {
                          const position = results.products.length + index;
                          return (
                            <li key={category.slug}>
                              <button
                                id={`suggestion-${position}`}
                                type="button"
                                onClick={() => go(`/category/${category.slug}`)}
                                className={cn(
                                  'hover:text-clay text-sm',
                                  highlighted === position && 'text-clay',
                                )}
                              >
                                <Highlight text={category.name} query={query} />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  {results.brands.length > 0 && (
                    <div>
                      <p className="text-eyebrow text-muted mb-4 uppercase">Brands</p>
                      <ul className="space-y-2.5">
                        {results.brands.map((brand, index) => {
                          const position =
                            results.products.length + results.categories.length + index;
                          return (
                            <li key={brand.slug}>
                              <button
                                id={`suggestion-${position}`}
                                type="button"
                                onClick={() => go(`/brands/${brand.slug}`)}
                                className={cn(
                                  'hover:text-clay text-sm',
                                  highlighted === position && 'text-clay',
                                )}
                              >
                                <Highlight text={brand.name} query={query} />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  <p className="text-subtle hidden text-xs md:block">
                    Use ↑ ↓ to navigate, Enter to open.{' '}
                    <Link href="/faq" onClick={close} className="underline">
                      Need help?
                    </Link>
                  </p>
                </div>
              </div>
            )}
          </div>
        </Container>
      </div>
    </div>
  );
}
