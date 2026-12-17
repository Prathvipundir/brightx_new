'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, SlidersHorizontal, X, Search } from 'lucide-react';
import { ProductGrid } from './product-rail';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/primitives';
import { Checkbox } from '@/components/ui/form';
import { useOverlay } from '@/components/ui/interactive';
import type { Product } from '@/lib/types';
import { cn, discountPercent, pluralize } from '@/lib/utils';

type Facet = 'category' | 'brand' | 'subcategory';

const SORTS = [
  { value: 'featured', label: 'Featured' },
  { value: 'newest', label: 'New arrivals' },
  { value: 'price-asc', label: 'Price: low to high' },
  { value: 'price-desc', label: 'Price: high to low' },
  { value: 'rating', label: 'Top rated' },
  { value: 'discount', label: 'Biggest discount' },
] as const;

type Sort = (typeof SORTS)[number]['value'];

const PRICE_BANDS = [
  { id: 'u200', label: 'Under ₹200', min: 0, max: 199 },
  { id: '200-500', label: '₹200 – ₹500', min: 200, max: 500 },
  { id: '500-1000', label: '₹501 – ₹1,000', min: 501, max: 1000 },
  { id: 'o1000', label: 'Over ₹1,000', min: 1001, max: Infinity },
];

/** Product tags that act as shoppable collections (e.g. /products?tag=bestseller). */
const TAG_LABELS: Record<string, string> = {
  bestseller: 'Bestsellers',
  featured: 'Featured',
  'value-pack': 'Value packs',
};
const tagLabel = (tag: string) => TAG_LABELS[tag] ?? tag.replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());

interface Filters {
  q: string;
  tag: string;
  categories: string[];
  brands: string[];
  subcategories: string[];
  prices: string[];
  minRating: number;
  onSale: boolean;
  inStock: boolean;
}

const EMPTY: Filters = {
  q: '',
  tag: '',
  categories: [],
  brands: [],
  subcategories: [],
  prices: [],
  minRating: 0,
  onSale: false,
  inStock: false,
};

const PAGE_SIZE = 12;

/** Unique [value, label] pairs, sorted by label. */
function distinct(products: Product[], pick: (product: Product) => [string, string]): [string, string][] {
  const map = new Map(products.map(pick));
  return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
}

/** A live sale price, or a meaningful markdown from the MRP. */
function isOnSale(product: Product): boolean {
  return product.price < product.listPrice || discountPercent(product.mrp, product.price) >= 20;
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function ProductListing({
  products,
  facets = ['category', 'brand', 'subcategory'],
  emptyAction,
}: {
  products: Product[];
  facets?: Facet[];
  emptyAction?: ReactNode;
}) {
  const params = useSearchParams();
  const [filters, setFilters] = useState<Filters>(() => ({
    ...EMPTY,
    q: params.get('q') ?? '',
    tag: params.get('tag') ?? '',
    subcategories: params.get('sub') ? [params.get('sub')!] : [],
    onSale: params.get('sale') === '1',
    brands: params.get('brand') ? [params.get('brand')!] : [],
  }));
  const [sort, setSort] = useState<Sort>(() => {
    const value = params.get('sort');
    return SORTS.some((option) => option.value === value) ? (value as Sort) : 'featured';
  });
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  useOverlay(drawerOpen, closeDrawer);

  // Reflect the main state in the URL so it can be shared, without a navigation.
  useEffect(() => {
    const url = new URL(window.location.href);
    const set = (key: string, value: string | null) =>
      value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
    set('sort', sort === 'featured' ? null : sort);
    set('sub', filters.subcategories.length === 1 ? filters.subcategories[0]! : null);
    set('sale', filters.onSale ? '1' : null);
    set('tag', filters.tag || null);
    set('q', filters.q.trim() || null);
    window.history.replaceState(window.history.state, '', url);
  }, [sort, filters.subcategories, filters.onSale, filters.tag, filters.q]);

  const hasRatings = products.some((product) => product.reviewCount > 0);

  const options = useMemo(() => {
    const count = (predicate: (product: Product) => boolean) => products.filter(predicate).length;
    return {
      categories: distinct(products, (p) => [p.category, p.categoryName]).map(([value, label]) => ({
        value,
        label,
        count: count((p) => p.category === value),
      })),
      brands: distinct(products, (p) => [p.brand, p.brandName]).map(([value, label]) => ({
        value,
        label,
        count: count((p) => p.brand === value),
      })),
      subcategories: [...new Set(products.map((product) => product.subcategory).filter(Boolean))].map((value) => ({
        value,
        label: value,
        count: count((p) => p.subcategory === value),
      })),
      prices: PRICE_BANDS.map((band) => ({
        value: band.id,
        label: band.label,
        count: count((p) => p.price >= band.min && p.price <= band.max),
      })).filter((option) => option.count > 0),
    };
  }, [products]);

  const filtered = useMemo(() => {
    const words = filters.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const result = products.filter((product) => {
      if (filters.tag && !product.tags.includes(filters.tag)) return false;
      if (words.length) {
        const haystack = `${product.name} ${product.categoryName} ${product.subcategory} ${product.sizes.join(' ')}`.toLowerCase();
        if (!words.every((word) => haystack.includes(word))) return false;
      }
      if (filters.categories.length && !filters.categories.includes(product.category)) return false;
      if (filters.brands.length && !filters.brands.includes(product.brand)) return false;
      if (filters.subcategories.length && !filters.subcategories.includes(product.subcategory))
        return false;
      if (
        filters.prices.length &&
        !filters.prices.some((id) => {
          const band = PRICE_BANDS.find((item) => item.id === id)!;
          return product.price >= band.min && product.price <= band.max;
        })
      )
        return false;
      if (filters.minRating && product.rating < filters.minRating) return false;
      if (filters.onSale && !isOnSale(product)) return false;
      if (filters.inStock && !product.inStock) return false;
      return true;
    });
    const sorters: Record<Sort, (a: Product, b: Product) => number> = {
      featured: (a, b) =>
        Number(b.tags.includes('featured')) - Number(a.tags.includes('featured')) ||
        b.reviewCount - a.reviewCount,
      newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
      'price-asc': (a, b) => a.price - b.price,
      'price-desc': (a, b) => b.price - a.price,
      rating: (a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount,
      discount: (a, b) => discountPercent(b.mrp, b.price) - discountPercent(a.mrp, a.price),
    };
    return [...result].sort(sorters[sort]);
  }, [products, filters, sort]);

  const update = (next: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...next }));
    setVisible(PAGE_SIZE);
  };

  const chips = [
    ...(filters.tag ? [{ label: tagLabel(filters.tag), clear: () => update({ tag: '' }) }] : []),
    ...(filters.q.trim() ? [{ label: `“${filters.q.trim()}”`, clear: () => update({ q: '' }) }] : []),
    ...filters.subcategories.map((value) => ({
      label: value,
      clear: () => update({ subcategories: toggle(filters.subcategories, value) }),
    })),
    ...filters.categories.map((value) => ({
      label: products.find((item) => item.category === value)?.categoryName ?? value,
      clear: () => update({ categories: toggle(filters.categories, value) }),
    })),
    ...filters.brands.map((value) => ({
      label: products.find((item) => item.brand === value)?.brandName ?? value,
      clear: () => update({ brands: toggle(filters.brands, value) }),
    })),
    ...filters.prices.map((value) => ({
      label: PRICE_BANDS.find((item) => item.id === value)?.label ?? value,
      clear: () => update({ prices: toggle(filters.prices, value) }),
    })),
    ...(filters.minRating
      ? [{ label: `${filters.minRating}★ & up`, clear: () => update({ minRating: 0 }) }]
      : []),
    ...(filters.onSale ? [{ label: 'On sale', clear: () => update({ onSale: false }) }] : []),
    ...(filters.inStock ? [{ label: 'In stock', clear: () => update({ inStock: false }) }] : []),
  ];

  const filterPanel = (
    <div className="divide-line divide-y">
      {facets.includes('subcategory') && options.subcategories.length > 1 && (
        <FilterGroup title="Fragrance">
          {options.subcategories.map((option) => (
            <Checkbox
              key={option.value}
              label={<OptionLabel label={option.label} count={option.count} />}
              checked={filters.subcategories.includes(option.value)}
              onChange={() =>
                update({ subcategories: toggle(filters.subcategories, option.value) })
              }
            />
          ))}
        </FilterGroup>
      )}
      {facets.includes('category') && options.categories.length > 1 && (
        <FilterGroup title="Category">
          {options.categories.map((option) => (
            <Checkbox
              key={option.value}
              label={<OptionLabel label={option.label} count={option.count} />}
              checked={filters.categories.includes(option.value)}
              onChange={() => update({ categories: toggle(filters.categories, option.value) })}
            />
          ))}
        </FilterGroup>
      )}
      {facets.includes('brand') && options.brands.length > 1 && (
        <FilterGroup title="Brand">
          {options.brands.map((option) => (
            <Checkbox
              key={option.value}
              label={<OptionLabel label={option.label} count={option.count} />}
              checked={filters.brands.includes(option.value)}
              onChange={() => update({ brands: toggle(filters.brands, option.value) })}
            />
          ))}
        </FilterGroup>
      )}
      <FilterGroup title="Price">
        {options.prices.map((option) => (
          <Checkbox
            key={option.value}
            label={<OptionLabel label={option.label} count={option.count} />}
            checked={filters.prices.includes(option.value)}
            onChange={() => update({ prices: toggle(filters.prices, option.value) })}
          />
        ))}
      </FilterGroup>
      {hasRatings && (
      <FilterGroup title="Rating">
        <div className="flex flex-wrap gap-2">
          {[4.5, 4, 3].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => update({ minRating: filters.minRating === value ? 0 : value })}
              aria-pressed={filters.minRating === value}
              className={cn(
                'h-9 rounded-full px-4 text-xs ring-1 transition-colors',
                filters.minRating === value
                  ? 'bg-forest text-ivory ring-forest'
                  : 'ring-line hover:ring-forest',
              )}
            >
              {value}★ & up
            </button>
          ))}
        </div>
      </FilterGroup>
      )}
      <FilterGroup title="Availability">
        <Checkbox
          label="Offers (20% off MRP or more)"
          checked={filters.onSale}
          onChange={() => update({ onSale: !filters.onSale })}
        />
        <Checkbox
          label="In stock only"
          checked={filters.inStock}
          onChange={() => update({ inStock: !filters.inStock })}
        />
      </FilterGroup>
    </div>
  );

  return (
    <div>
      {/* Toolbar */}
      <div className="border-line bg-ivory/90 sticky top-[var(--header-height,64px)] z-20 -mx-5 mb-8 flex items-center justify-between gap-4 border-y px-5 py-3 backdrop-blur sm:-mx-8 sm:px-8 lg:static lg:mx-0 lg:border-t-0 lg:bg-transparent lg:px-0 lg:pt-0 lg:pb-5 lg:backdrop-blur-none">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="ring-line flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium ring-1 lg:hidden"
        >
          <SlidersHorizontal className="size-4" /> Filter
          {chips.length > 0 && (
            <span className="bg-forest text-ivory grid size-5 place-items-center rounded-full text-[10px]">
              {chips.length}
            </span>
          )}
        </button>
        <label className="relative min-w-0 flex-1 lg:max-w-sm">
          <span className="sr-only">Search these products</span>
          <Search className="text-muted pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
          <input
            type="search"
            value={filters.q}
            onChange={(event) => update({ q: event.target.value })}
            placeholder="Search products"
            className="bg-paper ring-line focus:ring-forest h-10 w-full rounded-full pr-4 pl-10 text-sm ring-1 focus:ring-2 focus:outline-none"
          />
        </label>
        <p className="text-muted hidden text-sm xl:block" aria-live="polite">
          {pluralize(filtered.length, 'product')}
        </p>
        <label className="relative flex shrink-0 items-center gap-2 text-sm">
          <span className="text-muted max-sm:sr-only">Sort by</span>
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as Sort)}
            className="h-9 cursor-pointer appearance-none bg-transparent pr-6 text-sm font-medium focus:outline-none"
          >
            {SORTS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-0 size-3.5" />
        </label>
      </div>

      <div className="grid gap-10 lg:grid-cols-[240px_1fr] xl:gap-14">
        <aside className="hidden lg:block" aria-label="Filters">
          <div className="sticky top-28">
            <div className="flex items-center justify-between pb-2">
              <p className="text-sm font-medium">Filters</p>
              {chips.length > 0 && (
                <button
                  type="button"
                  onClick={() => update(EMPTY)}
                  className="text-muted hover:text-ink text-xs underline underline-offset-4"
                >
                  Clear all
                </button>
              )}
            </div>
            {filterPanel}
          </div>
        </aside>

        <div>
          {chips.length > 0 && (
            <div className="mb-8 flex flex-wrap items-center gap-2">
              {chips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={chip.clear}
                  className="bg-mint-soft text-forest-dark hover:bg-mint/40 flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors"
                >
                  {chip.label} <X className="size-3" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => update(EMPTY)}
                className="text-muted hover:text-ink ml-1 text-xs underline underline-offset-4"
              >
                Clear all
              </button>
            </div>
          )}

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Search className="size-6" />}
              title="Nothing matches, yet"
              description="Try a different search or remove a filter or two."
              action={
                emptyAction ?? (
                  <Button variant="outline" onClick={() => update(EMPTY)}>
                    Clear filters
                  </Button>
                )
              }
            />
          ) : (
            <>
              <ProductGrid products={filtered.slice(0, visible)} className="lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" />
              <div className="mt-16 flex flex-col items-center gap-4">
                <p className="text-muted text-xs">
                  Showing {Math.min(visible, filtered.length)} of {filtered.length}
                </p>
                <div className="bg-line h-px w-48">
                  <div
                    className="bg-forest ease-premium h-px transition-all duration-700"
                    style={{
                      width: `${(Math.min(visible, filtered.length) / filtered.length) * 100}%`,
                    }}
                  />
                </div>
                {visible < filtered.length && (
                  <Button
                    variant="outline"
                    className="mt-2"
                    onClick={() => setVisible((value) => value + PAGE_SIZE)}
                  >
                    Load more
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Mobile filter drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[60] lg:hidden"
          role="dialog"
          aria-modal
          aria-label="Filters"
        >
          <button
            type="button"
            className="animate-fade-in bg-ink/40 absolute inset-0"
            onClick={closeDrawer}
            aria-label="Close filters"
          />
          <div className="animate-slide-in-left bg-ivory absolute inset-y-0 left-0 flex w-[88%] max-w-sm flex-col">
            <div className="border-line flex items-center justify-between border-b px-5 py-4">
              <p className="font-display text-2xl">Filter</p>
              <button type="button" onClick={closeDrawer} className="p-2" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5">{filterPanel}</div>
            <div className="border-line grid grid-cols-2 gap-3 border-t p-5">
              <Button variant="secondary" onClick={() => update(EMPTY)}>
                Clear
              </Button>
              <Button onClick={closeDrawer}>Show {filtered.length}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="py-5">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between text-[13px] font-medium"
        aria-expanded={open}
      >
        {title}
        <ChevronDown
          className={cn(
            'text-muted size-4 transition-transform duration-300',
            open && 'rotate-180',
          )}
        />
      </button>
      <div
        className={cn(
          'ease-premium grid transition-[grid-template-rows] duration-400',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden">
          <div className="flex flex-col gap-3 pt-4">{children}</div>
        </div>
      </div>
    </div>
  );
}

function OptionLabel({ label, count }: { label: string; count: number }) {
  return (
    <span className="flex gap-2">
      {label} <span className="text-subtle">{count}</span>
    </span>
  );
}

export function ListingSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-6 xl:grid-cols-4">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index}>
          <div className="skeleton aspect-square rounded-[var(--radius-image)]" />
          <div className="skeleton mt-4 h-3 w-1/3" />
          <div className="skeleton mt-2 h-4 w-3/4" />
          <div className="skeleton mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
