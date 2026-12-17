'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Heart, ShoppingBag, X } from 'lucide-react';
import { ProductRail } from '@/components/product/product-rail';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState, Price, SectionHeading, Skeleton } from '@/components/ui/primitives';
import { useHydrated } from '@/components/ui/interactive';
import { useProductList } from '@/lib/api/browser';
import { isQuickAdd } from '@/lib/products';
import { apiGet, qs } from '@/lib/api/http';
import { type ApiPaged, type ApiProductSummary, toProduct } from '@/lib/api/mappers';
import { useShop } from '@/lib/store';
import type { Product } from '@/lib/types';
import { cn } from '@/lib/utils';

export function WishlistView() {
  const hydrated = useHydrated();
  const wishlist = useShop((state) => state.wishlist);
  const [loaded, setLoaded] = useState<{ key: string; products: Product[] } | null>(null);
  const key = [...wishlist].sort().join(',');
  const suggestions = useProductList({ tag: 'bestseller', pageSize: 8 }, hydrated && wishlist.length === 0);

  useEffect(() => {
    if (!hydrated || !key) return;
    const controller = new AbortController();
    apiGet<ApiPaged<ApiProductSummary>>(`/catalog/products${qs({ ids: key, pageSize: 100 })}`, { signal: controller.signal })
      .then((page) => setLoaded({ key, products: page.data.map(toProduct) }))
      .catch(() => setLoaded({ key, products: [] }));
    return () => controller.abort();
  }, [hydrated, key]);

  if (!hydrated || (key && loaded?.key !== key)) {
    return (
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 xl:grid-cols-4">
        {Array.from({ length: Math.max(2, Math.min(wishlist.length, 4)) }, (_, index) => (
          <Skeleton key={index} className="aspect-square rounded-[var(--radius-image)]" />
        ))}
      </div>
    );
  }

  // Keep the order the shopper saved them in.
  const byId = new Map((loaded?.products ?? []).map((product) => [product.id, product]));
  const items = wishlist.map((id) => byId.get(id)).filter((item): item is Product => Boolean(item));

  if (items.length === 0) {
    return (
      <>
        <EmptyState
          icon={<Heart className="size-6" />}
          title="Nothing saved yet"
          description="Tap the heart on any product to save it here for later."
          action={<ButtonLink href="/products">Shop all products</ButtonLink>}
        />
        {suggestions && suggestions.length > 0 && (
          <section className="mt-12">
            <SectionHeading eyebrow="Start here" title="Bestsellers" />
            <ProductRail products={suggestions} />
          </section>
        )}
      </>
    );
  }

  return (
    <div>
      <p className="text-muted mb-8 text-sm">
        {items.length} saved {items.length === 1 ? 'product' : 'products'}
      </p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-6 xl:grid-cols-4">
        {items.map((product) => (
          <WishlistItem key={product.id} product={product} />
        ))}
      </ul>
    </div>
  );
}

function WishlistItem({ product }: { product: Product }) {
  const toggle = useShop((state) => state.toggleWishlist);
  const addToCart = useShop((state) => state.addToCart);
  const [busy, setBusy] = useState(false);
  const quickAdd = isQuickAdd(product);

  async function moveToBag() {
    if (!product.defaultVariantId) return;
    setBusy(true);
    const added = await addToCart({ variantId: product.defaultVariantId, name: product.name, image: product.images[0] });
    if (added) await toggle(product.id);
    setBusy(false);
  }

  return (
    <li className="group animate-fade-in flex flex-col">
      <div className="bg-sand relative aspect-square overflow-hidden rounded-[var(--radius-image)]">
        <Link href={`/products/${product.slug}`}>
          {product.images[0] && (
            <Image
              src={product.images[0]}
              alt={product.name}
              fill
              sizes="(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 48vw"
              className={cn(
                'object-contain p-4 transition-transform duration-500 group-hover:scale-105',
                !product.inStock && 'opacity-60 grayscale',
              )}
            />
          )}
        </Link>
        <button
          type="button"
          onClick={() => void toggle(product.id)}
          className="bg-paper/90 absolute top-3 right-3 grid size-9 place-items-center rounded-full shadow-sm transition-transform hover:scale-110"
          aria-label={`Remove ${product.name} from wishlist`}
        >
          <X className="size-4" />
        </button>
      </div>
      <Link href={`/products/${product.slug}`} className="mt-3 text-sm font-medium hover:underline">
        {product.name}
      </Link>
      {product.sizes[0] && <p className="text-muted mt-0.5 text-xs">{product.sizes.join(' · ')}</p>}
      <Price price={product.price} mrp={product.mrp} className="mt-2" />
      <div className="mt-3">
        {!product.inStock ? (
          <Button variant="secondary" size="sm" className="w-full" disabled>
            Out of stock
          </Button>
        ) : quickAdd ? (
          <Button size="sm" className="w-full" loading={busy} onClick={() => void moveToBag()} icon={<ShoppingBag className="size-3.5" />}>
            Move to cart
          </Button>
        ) : (
          <ButtonLink href={`/products/${product.slug}`} size="sm" variant="secondary" className="w-full">
            Choose options
          </ButtonLink>
        )}
      </div>
    </li>
  );
}
