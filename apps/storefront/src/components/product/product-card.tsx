'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Check, Eye, Heart, ShoppingBag } from 'lucide-react';
import { Button, ButtonLink } from '@/components/ui/button';
import { Badge, Price, Rating } from '@/components/ui/primitives';
import { FadeImage, Modal } from '@/components/ui/interactive';
import { isQuickAdd } from '@/lib/products';
import { apiGet } from '@/lib/api/http';
import { type ApiProductDetail, toProductDetail } from '@/lib/api/mappers';
import { useShop } from '@/lib/store';
import type { Product, ProductDetail } from '@/lib/types';
import { cn, discountPercent } from '@/lib/utils';

export function WishlistButton({
  product,
  className,
  variant = 'overlay',
}: {
  product: Product;
  className?: string;
  variant?: 'overlay' | 'outline';
}) {
  const active = useShop((state) => state.hydrated && state.wishlist.includes(product.id));
  const toggle = useShop((state) => state.toggleWishlist);
  const toast = useShop((state) => state.toast);

  return (
    <button
      type="button"
      onClick={async (event) => {
        event.preventDefault();
        const wasActive = active;
        const added = await toggle(product.id);
        if (added === wasActive) return; // the change failed (the store shows the error)
        toast({
          title: added ? 'Saved to wishlist' : 'Removed from wishlist',
          description: product.name,
          image: product.images[0],
          action: added ? { label: 'View', href: '/wishlist' } : undefined,
        });
      }}
      aria-pressed={active}
      aria-label={
        active ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`
      }
      className={cn(
        'ease-premium grid place-items-center transition-all duration-300',
        variant === 'overlay'
          ? 'bg-paper/85 hover:bg-paper size-9 rounded-full backdrop-blur hover:scale-110'
          : 'ring-line hover:ring-forest size-12 rounded-full ring-1',
        className,
      )}
    >
      <Heart
        className={cn('size-4 transition-colors', active ? 'fill-forest text-forest' : 'text-ink')}
        strokeWidth={1.5}
      />
    </button>
  );
}

export function ProductCard({
  product,
  priority = false,
  sizes = '(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 48vw',
}: {
  product: Product;
  priority?: boolean;
  sizes?: string;
}) {
  const addToCart = useShop((state) => state.addToCart);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [quickView, setQuickView] = useState(false);
  const href = `/products/${product.slug}`;
  const off = discountPercent(product.mrp, product.price);
  const soldOut = !product.inStock;
  const lowStock = !soldOut && product.stock <= 5;
  const quick = isQuickAdd(product);
  const details = [product.subcategory, product.categoryName].filter(Boolean).join(' · ');

  async function add() {
    if (!product.defaultVariantId) return;
    setAdding(true);
    const ok = await addToCart({ variantId: product.defaultVariantId, name: product.name, image: product.images[0] });
    setAdding(false);
    if (ok) {
      setAdded(true);
      setTimeout(() => setAdded(false), 1800);
    }
  }

  return (
    <article className="group/card bg-paper ring-line hover:shadow-soft relative flex flex-col rounded-[var(--radius-card)] p-2.5 ring-1 transition-shadow duration-300 sm:p-3">
      <div className="bg-mint-soft/60 relative aspect-square overflow-hidden rounded-[var(--radius-image)]">
        <Link href={href} className="absolute inset-0" aria-label={product.name}>
          {product.images[0] && (
            <FadeImage
              src={product.images[0]}
              alt={product.name}
              fill
              sizes={sizes}
              priority={priority}
              className={cn(
                'object-contain p-3 transition-transform duration-500 group-hover/card:scale-[1.06] sm:p-4',
                soldOut && 'opacity-60 grayscale',
              )}
            />
          )}
        </Link>

        <div className="pointer-events-none absolute top-2 left-2 flex flex-col items-start gap-1.5">
          {soldOut ? (
            <Badge>Out of stock</Badge>
          ) : (
            off >= 5 && (
              <span className="bg-forest text-ivory rounded-full px-2 py-0.5 text-[11px] font-medium">{off}% off</span>
            )
          )}
        </div>

        <WishlistButton product={product} className="absolute top-2 right-2" />

        <button
          type="button"
          onClick={() => setQuickView(true)}
          className="bg-paper/95 text-ink hover:bg-forest hover:text-ivory shadow-soft absolute inset-x-2 bottom-2 hidden h-9 items-center justify-center gap-1.5 rounded-full text-xs font-medium opacity-0 transition-all duration-300 group-hover/card:opacity-100 focus-visible:opacity-100 lg:flex"
        >
          <Eye className="size-3.5" /> Quick view
        </button>
      </div>

      <div className="flex flex-1 flex-col px-1 pt-3">
        {details && <p className="text-muted line-clamp-1 text-[11px] sm:text-xs">{details}</p>}
        <h3 className="mt-1 line-clamp-2 text-sm leading-5 font-medium">
          <Link href={href} className="hover:text-forest transition-colors">
            {product.name}
          </Link>
        </h3>
        {product.sizes.length > 0 && (
          <p className="text-muted mt-1 text-xs">{product.sizes.length > 1 ? `${product.sizes.length} sizes` : product.sizes[0]}</p>
        )}
        {product.reviewCount > 0 && <Rating value={product.rating} count={product.reviewCount} className="mt-1.5" />}
        <Price price={product.price} mrp={product.mrp} className="mt-2" />
        {lowStock && <p className="text-warning mt-1 text-[11px]">Only {product.stock} left</p>}
        <div className="mt-auto pt-3">
          {soldOut ? (
            <Link href={href} className="ring-line text-muted flex h-9 items-center justify-center rounded-full text-xs font-medium ring-1">
              View details
            </Link>
          ) : quick ? (
            <button
              type="button"
              disabled={adding}
              onClick={() => void add()}
              className={cn(
                'flex h-9 w-full items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-colors disabled:opacity-70 sm:text-[13px]',
                added ? 'bg-mint text-forest-dark' : 'bg-forest text-ivory hover:bg-forest-dark',
              )}
            >
              {added ? <Check className="size-3.5" /> : <ShoppingBag className="size-3.5" />}
              {added ? 'Added' : adding ? 'Adding…' : 'Add to cart'}
            </button>
          ) : (
            <Link href={href} className="bg-forest text-ivory hover:bg-forest-dark flex h-9 items-center justify-center rounded-full text-xs font-medium transition-colors sm:text-[13px]">
              Choose options
            </Link>
          )}
        </div>
      </div>

      {quickView && <QuickView product={product} onClose={() => setQuickView(false)} onAdd={quick ? add : undefined} />}
    </article>
  );
}

/** Product summary in a modal: image, price, description and key details. */
function QuickView({ product, onClose, onAdd }: { product: Product; onClose: () => void; onAdd?: () => Promise<void> }) {
  const [detail, setDetail] = useState<ProductDetail | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiGet<ApiProductDetail>(`/catalog/products/${encodeURIComponent(product.slug)}`, { signal: controller.signal })
      .then((data) => setDetail(toProductDetail(data)))
      .catch(() => undefined);
    return () => controller.abort();
  }, [product.slug]);

  const specs = detail?.specs.filter((spec) => !/how to use/i.test(spec.label)) ?? [];
  return (
    <Modal open onClose={onClose} title={product.name} className="sm:max-w-3xl!">
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="bg-mint-soft/60 relative aspect-square overflow-hidden rounded-[var(--radius-image)]">
          {product.images[0] && <FadeImage src={product.images[0]} alt={product.name} fill sizes="(min-width: 640px) 360px, 90vw" className="object-contain p-4" />}
        </div>
        <div className="flex flex-col">
          <Price price={product.price} mrp={product.mrp} size="md" />
          <p className="text-muted mt-1 text-xs">Inclusive of all taxes</p>
          {detail ? (
            <>
              {detail.description && <p className="text-ink-soft mt-4 line-clamp-5 text-sm leading-6">{detail.description}</p>}
              {specs.length > 0 && (
                <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                  {specs.map((spec) => (
                    <div key={spec.label} className="contents">
                      <dt className="text-muted">{spec.label}</dt>
                      <dd>{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </>
          ) : (
            <div className="mt-4 space-y-2">
              <div className="skeleton h-3 w-full" />
              <div className="skeleton h-3 w-5/6" />
              <div className="skeleton h-3 w-2/3" />
            </div>
          )}
          <div className="mt-auto flex flex-col gap-2 pt-6">
            {onAdd && product.inStock && (
              <Button
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  await onAdd();
                  setBusy(false);
                  onClose();
                }}
              >
                Add to cart
              </Button>
            )}
            <ButtonLink href={`/products/${product.slug}`} variant="secondary">
              View full details
            </ButtonLink>
          </div>
        </div>
      </div>
    </Modal>
  );
}
