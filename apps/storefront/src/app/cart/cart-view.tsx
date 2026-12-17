'use client';

import Image from 'next/image';
import Link from 'next/link';
import { AlertCircle, Heart, Lock, ShoppingBag, X } from 'lucide-react';
import { CouponForm, GiftWrapOption, TotalsTable } from '@/components/commerce/order-summary';
import { FreeShippingProgress } from '@/components/layout/cart-drawer';
import { ProductRail } from '@/components/product/product-rail';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState, SectionHeading, Skeleton } from '@/components/ui/primitives';
import { QuantityStepper, useHydrated } from '@/components/ui/interactive';
import { useProductList } from '@/lib/api/browser';
import { useShop } from '@/lib/store';
import type { PublicConfig } from '@/lib/types';
import { cn, formatINR } from '@/lib/utils';

export function CartView({ config }: { config: PublicConfig }) {
  const hydrated = useHydrated();
  const cart = useShop((state) => state.cart);
  const busy = useShop((state) => state.cartBusy);
  const updateQuantity = useShop((state) => state.updateQuantity);
  const remove = useShop((state) => state.removeFromCart);
  const moveToWishlist = useShop((state) => state.moveToWishlist);
  const user = useShop((state) => state.user);
  const suggestions = useProductList({ tag: 'bestseller', pageSize: 12 }, hydrated);

  if (!hydrated || (cart === null && busy)) {
    return (
      <div className="grid gap-12 lg:grid-cols-[1fr_400px]">
        <div className="space-y-4">
          {Array.from({ length: 2 }, (_, index) => (
            <Skeleton key={index} className="h-36 rounded-[var(--radius-card)]" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-[var(--radius-card)]" />
      </div>
    );
  }

  const lines = cart?.items ?? [];
  const inCart = new Set(lines.map((line) => line.product.id));
  const recommendations = (suggestions ?? []).filter((product) => !inCart.has(product.id)).slice(0, 8);

  if (!cart || lines.length === 0) {
    return (
      <>
        <EmptyState
          icon={<ShoppingBag className="size-6" />}
          title="Your cart is empty"
          description={
            user
              ? 'Items you add will appear here.'
              : 'Items you add will appear here. Sign in to see anything you added on another device.'
          }
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <ButtonLink href="/products">Start shopping</ButtonLink>
              {!user && (
                <ButtonLink href="/login?next=/cart" variant="secondary">
                  Sign in
                </ButtonLink>
              )}
            </div>
          }
        />
        {recommendations.length > 0 && (
          <section className="mt-16">
            <SectionHeading eyebrow="Bestsellers" title="Popular right now" />
            <ProductRail products={recommendations} />
          </section>
        )}
      </>
    );
  }

  const { totals } = cart;

  return (
    <>
      <div className="grid gap-10 lg:grid-cols-[1fr_400px] lg:gap-14">
        <section aria-label="Items in your cart">
          {config.freeShippingThreshold > 0 && (
            <div className="bg-paper ring-line mb-6 rounded-[var(--radius-card)] p-5 ring-1">
              <FreeShippingProgress amount={totals.amountToFreeShipping} subtotal={totals.subtotal} />
            </div>
          )}
          {cart.hasIssues && (
            <p className="bg-warning-soft text-warning mb-6 flex items-center gap-2 rounded-xl px-4 py-3 text-sm" role="alert">
              <AlertCircle className="size-4 shrink-0" /> Some items need your attention before checkout.
            </p>
          )}
          <ul className="space-y-4">
            {lines.map((line) => (
              <li
                key={line.id}
                className={cn(
                  'animate-fade-in bg-paper ring-line flex gap-4 rounded-[var(--radius-card)] p-4 ring-1 transition-opacity md:gap-6 md:p-5',
                  busy && 'opacity-70',
                )}
              >
                <Link
                  href={`/products/${line.product.slug}`}
                  className="bg-sand relative size-24 shrink-0 overflow-hidden rounded-[var(--radius-image)] md:size-32"
                >
                  {line.product.image && (
                    <Image
                      src={line.product.image}
                      alt={line.product.name}
                      fill
                      sizes="128px"
                      className="object-contain p-2 transition-transform duration-700 hover:scale-105"
                    />
                  )}
                </Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/products/${line.product.slug}`}
                        className="block font-medium leading-snug hover:underline md:text-lg"
                      >
                        {line.product.name}
                      </Link>
                      <p className="text-muted mt-1 text-sm">{line.title}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void remove(line.id)}
                      disabled={busy}
                      className="text-muted hover:text-ink -mt-1 -mr-1 h-fit rounded-full p-1.5"
                      aria-label={`Remove ${line.product.name}`}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <p className="mt-2 text-sm">
                    <span className="font-medium">{formatINR(line.unitPrice)}</span>
                    {line.mrp > line.unitPrice && (
                      <span className="text-subtle ml-2 line-through">{formatINR(line.mrp)}</span>
                    )}
                  </p>
                  {line.issue && <p className="text-danger mt-1 text-xs">{line.issue}</p>}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-3">
                    <QuantityStepper
                      size="sm"
                      value={line.quantity}
                      max={Math.max(1, Math.min(line.available, config.maxQuantityPerItem))}
                      onChange={(value) => void updateQuantity(line.id, value)}
                    />
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void moveToWishlist(line.id)}
                        className="text-muted hover:text-ink hidden items-center gap-1.5 text-xs sm:flex"
                      >
                        <Heart className="size-3.5" /> Save for later
                      </button>
                      <p className="font-medium">{formatINR(line.lineTotal)}</p>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <aside className="lg:sticky lg:top-24 lg:self-start" aria-label="Order summary">
          <div className="bg-paper ring-line space-y-6 rounded-[var(--radius-card)] p-6 ring-1 md:p-8">
            <h2 className="font-display text-2xl">Order summary</h2>
            <CouponForm cart={cart} />
            <GiftWrapOption cart={cart} fee={config.giftWrapFee} />
            <TotalsTable totals={totals} />
            {cart.hasIssues ? (
              <p className="text-danger text-center text-sm">Update the items above to continue.</p>
            ) : (
              <ButtonLink href="/checkout" size="lg" className="w-full">
                <Lock className="size-4" /> Secure checkout
              </ButtonLink>
            )}
            <p className="text-muted text-center text-xs">
              Shipping and GST are confirmed at checkout.
            </p>
          </div>
        </aside>
      </div>

      {recommendations.length > 0 && (
        <section className="mt-20">
          <SectionHeading eyebrow="You may also need" title="Bestsellers" />
          <ProductRail products={recommendations} />
        </section>
      )}
    </>
  );
}
