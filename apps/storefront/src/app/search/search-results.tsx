'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { ListingSkeleton, ProductListing } from '@/components/product/product-listing';
import { ProductRail } from '@/components/product/product-rail';
import { Breadcrumbs, Eyebrow, SectionHeading } from '@/components/ui/primitives';
import { apiGet, qs } from '@/lib/api/http';
import { type ApiPaged, type ApiProductSummary, toProduct } from '@/lib/api/mappers';
import { useShop } from '@/lib/store';
import type { Product } from '@/lib/types';

/** Up to 300 matches, ranked by relevance by the API. */
async function searchAll(query: string, signal: AbortSignal): Promise<Product[]> {
  const items: Product[] = [];
  for (let page = 1; page <= 3; page += 1) {
    const result = await apiGet<ApiPaged<ApiProductSummary>>(`/catalog/products${qs({ q: query, page, pageSize: 100 })}`, { signal });
    items.push(...result.data.map(toProduct));
    if (page >= result.meta.totalPages) break;
  }
  return items;
}

export function SearchResults({ bestsellers, popularTerms }: { bestsellers: Product[]; popularTerms: string[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const query = params.get('q') ?? '';
  const [draft, setDraft] = useState(query);
  const addRecent = useShop((state) => state.addRecentSearch);
  const [found, setFound] = useState<{ query: string; products: Product[] } | null>(null);
  useEffect(() => {
    if (!query.trim()) return;
    const controller = new AbortController();
    searchAll(query.trim(), controller.signal)
      .then((products) => setFound({ query, products }))
      .catch(() => setFound({ query, products: [] }));
    return () => controller.abort();
  }, [query]);
  const loading = Boolean(query.trim()) && found?.query !== query;
  const results = found?.query === query ? found.products : [];

  const [lastQuery, setLastQuery] = useState(query);
  if (query !== lastQuery) {
    setLastQuery(query);
    setDraft(query);
  }

  function submit(term: string) {
    const value = term.trim();
    if (!value) return;
    addRecent(value);
    router.push(`/search?q=${encodeURIComponent(value)}`);
  }

  return (
    <>
      <header className="pt-8 pb-10 md:pt-12">
        <Breadcrumbs items={[{ label: 'Search' }]} />
        {query && results.length > 0 && <h1 className="sr-only">Search results for “{query}”</h1>}
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            submit(draft);
          }}
          className="border-ink mt-8 flex items-center gap-4 border-b pb-4"
        >
          <Search className="size-6 shrink-0" />
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Search BrightX"
            className="font-display text-display-sm placeholder:text-subtle min-w-0 flex-1 bg-transparent focus:outline-none"
            aria-label="Search"
          />
          <button
            type="submit"
            className="text-xs tracking-[0.14em] uppercase underline underline-offset-4"
          >
            Search
          </button>
        </form>
        {query && !loading && (
          <p className="text-muted mt-6 text-sm" aria-live="polite">
            {loading ? (
        <ListingSkeleton />
      ) : results.length > 0 ? (
              <>
                {results.length} {results.length === 1 ? 'result' : 'results'} for{' '}
                <span className="text-ink">“{query}”</span>
              </>
            ) : (
              <>
                No results for <span className="text-ink">“{query}”</span>
              </>
            )}
          </p>
        )}
      </header>

      {results.length > 0 ? (
        <ProductListing key={query} products={results} />
      ) : (
        <div>
          <div className="mb-20 flex flex-col items-center py-12 text-center">
            <div className="bg-sand mb-6 grid size-16 place-items-center rounded-full">
              <Search className="size-6" />
            </div>
            <h1 className="font-display text-4xl">
              {query ? 'We couldn’t find that' : 'What are you looking for?'}
            </h1>
            <p className="text-muted mt-3 max-w-md text-sm">
              {query
                ? 'Try a different spelling, or one of these popular searches.'
                : 'Search by product, brand or category.'}
            </p>
            <Eyebrow className="mt-10 mb-4">Popular searches</Eyebrow>
            <div className="flex flex-wrap justify-center gap-2">
              {popularTerms.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => submit(term)}
                  className="ring-line hover:bg-ink hover:text-ivory hover:ring-ink h-9 rounded-full px-4 text-sm ring-1 transition-colors"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
          <SectionHeading eyebrow="You might like" title="Bestsellers" />
          <ProductRail products={bestsellers} />
        </div>
      )}
    </>
  );
}
